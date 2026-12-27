import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { randomUUID } from 'crypto';
import { CreatePaymentSessionDto, RefundPaymentDto } from './dto/payment.dto.js';
import { StripeProvider } from './providers/stripe.provider.js';
import { RazorpayProvider } from './providers/razorpay.provider.js';
import { amountForPlan, billingPeriod, prices } from './test-checkout.js';
import { gatewayMode, liveConfigured, liveReadinessDiagnostics, liveReady } from './live-checkout.js';
import { entitlement } from '../agent/entitlement.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { Payment, PaymentDocument } from './schemas/payment.schema.js';
import { Subscription, SubscriptionDocument } from '../subscriptions/schemas/subscription.schema.js';
import { Plan, PlanDocument } from '../plans/schemas/plan.schema.js';

@Injectable()
export class PaymentsService {
  constructor(
    @InjectModel(Payment.name) private paymentModel: Model<PaymentDocument>,
    @InjectModel(Subscription.name) private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    private readonly stripeProvider: StripeProvider,
    private readonly razorpayProvider: RazorpayProvider,
    private readonly couponsService: CouponsService,
  ) {}

  async getCheckoutConfig() {
    const mode=gatewayMode();
    if(!mode || (mode==='LIVE'&&!await liveReady(this.paymentModel.db))) return {enabled:false,mode:mode||'UNAVAILABLE',reason:'Secure paid checkout is not available until the payment gateway and independent automation service are ready. Manual tools remain free.',plans:[]};
    const plans=(await this.planModel.find({status:'ACTIVE'}).lean()).filter(p=>amountForPlan(p)!==null).flatMap(p=>['DAY','MONTH'].map(period=>({id:p.id,slug:p.slug,name:p.name,billingPeriod:period,amount:amountForPlan(p,period),currency:'INR'})));
    return {enabled:plans.length>0,mode,reason:plans.length?'':'No approved active INR plans.',plans};
  }

  async getCheckoutDiagnostics() {
    const mode=gatewayMode()||'UNAVAILABLE';
    const live=await liveReadinessDiagnostics(this.paymentModel.db);
    let activeApprovedPlans=0;
    let planChecks:Array<{slug:string;status:string;currency:string;monthlyPrice:number;expectedPrice:number|null;approved:boolean}>=[];
    try{
      const plans=await this.planModel.find({}).lean();
      planChecks=plans.map((p:any)=>{
        const expectedPrice=(prices as Record<string,number>)[p.slug]??null;
        return {slug:p.slug,status:p.status,currency:p.currency,monthlyPrice:Number(p.monthlyPrice),expectedPrice,approved:amountForPlan(p)!==null};
      });
      activeApprovedPlans=planChecks.filter(p=>p.approved).length;
    }catch{activeApprovedPlans=0;}
    const testKey=(process.env.RAZORPAY_KEY_ID||'').trim();
    const testChecks={
      enableNewCheckout:(process.env.ENABLE_NEW_CHECKOUT||'').trim()==='true',
      razorpayTestModeIsTrue:(process.env.RAZORPAY_TEST_MODE||'').trim()==='true',
      testKeyFormatValid:/^rzp_test_[A-Za-z0-9]+$/.test(testKey),
      razorpayKeySecretPresent:!!(process.env.RAZORPAY_KEY_SECRET||'').trim(),
      razorpayWebhookSecretPresent:!!(process.env.RAZORPAY_WEBHOOK_SECRET||'').trim(),
    };
    return {
      mode,
      gatewayConfigured:mode!=='UNAVAILABLE',
      liveGatewayConfigured:liveConfigured(),
      testModeEnabled:mode==='TEST',
      activeApprovedPlans,
      planChecks,
      testChecks,
      checkoutAvailable:mode==='TEST'?activeApprovedPlans>0:(live.ready&&activeApprovedPlans>0),
      live,
    };
  }

  async createSession(user: {id:string;role?:string}, dto: CreatePaymentSessionDto) {
    const mode=gatewayMode();
    if(!mode||(mode==='LIVE'&&!await liveReady(this.paymentModel.db)))throw new ForbiddenException('Checkout is unavailable until the payment gateway and automation worker are ready.');
    if (user.role!=='USER'||!user.id)throw new ForbiddenException('Candidate account required.');
    if (dto.provider!=='RAZORPAY'||dto.couponCode)throw new BadRequestException('Only Razorpay checkout without coupons is supported.');
    const plan=await this.planModel.findOne({id:dto.planId,status:'ACTIVE'}).lean();
    const period=billingPeriod(dto.billingPeriod);
    if(!period)throw new BadRequestException('Invalid billing period.');
    if(mode==='LIVE'){
      const access=await entitlement(this.paymentModel.db,user.id,new Date(),{ignoreServiceTier:true});
      if(access.allowed)throw new BadRequestException('You already have paid access. Use it until expiry before buying another pass or plan.');
      if(access.reason!=='PAID_SUBSCRIPTION_REQUIRED')throw new ForbiddenException('Existing paid access could not be verified. No new order was created.');
      const unsettled=await this.paymentModel.exists({userId:user.id,testMode:false,status:'CAPTURE_VERIFIED'});
      if(unsettled)throw new BadRequestException('Your previous verified payment is being reconciled. Refresh billing before making another payment.');
    }
    const amount=amountForPlan(plan,period);
    if(!plan||amount===null)throw new BadRequestException('Active plan and exact advertised INR price required.');
    const id=randomUUID(),testMode=mode==='TEST';
    const payment=await this.paymentModel.create({id,userId:user.id,planId:plan.id,amount:amount/100,currency:'INR',billingPeriod:period,testMode,status:'PENDING'});
    try{
      const session=await this.razorpayProvider.createSession({userId:user.id,planId:plan.id,amount:amount/100,currency:'INR',receipt:id,successUrl:'',cancelUrl:''});
      const assigned=await this.paymentModel.updateOne({_id:payment._id,status:'PENDING'},{$set:{razorpayOrderId:session.sessionId}});
      if(assigned.modifiedCount!==1)throw new Error('Payment order assignment failed');
      return {paymentId:id,orderId:session.sessionId,keyId:(process.env.RAZORPAY_KEY_ID||'').trim(),amount,currency:'INR',billingPeriod:period,testMode};
    }catch(_err){
      await this.paymentModel.updateOne({_id:payment._id,status:'PENDING'},{$set:{status:'FAILED',failureReason:'Order creation failed'}});
      throw new BadRequestException('Order could not be created. No payment has been confirmed.');
    }
  }

  async refund(adminId: string, dto: RefundPaymentDto) {
    // Keep existing refund flow with provider; refunds are out-of-scope for Mongo migration here
    throw new BadRequestException('Refunds via admin not implemented for Mongo payments yet');
  }

  async getPayments(userId: string) {
    const payments = await this.paymentModel.find({ userId }).sort({ createdAt: -1 }).lean();
    const subIds = payments.map((p) => p.subscriptionId).filter(Boolean);
    const subs = await this.subscriptionModel.find({ id: { $in: subIds } }).lean();
    const planIds = payments.map((p) => p.planId).filter(Boolean);
    const plans = await this.planModel.find({ id: { $in: planIds } }).lean();
    const planMap = new Map(plans.map((p: any) => [p.id, p]));
    const subMap = new Map(subs.map((s: any) => [s.id, s]));
    return payments.map((p: any) => ({ ...p, subscription: subMap.get(p.subscriptionId), plan: planMap.get(p.planId) }));
  }

  async getAllPayments() {
    const payments = await this.paymentModel.find().sort({ createdAt: -1 }).lean();
    const subIds = payments.map((p) => p.subscriptionId).filter(Boolean);
    const subs = await this.subscriptionModel.find({ id: { $in: subIds } }).lean();
    const planIds = payments.map((p) => p.planId).filter(Boolean);
    const plans = await this.planModel.find({ id: { $in: planIds } }).lean();
    const subMap = new Map(subs.map((s: any) => [s.id, s]));
    const planMap = new Map(plans.map((p: any) => [p.id, p]));
    return payments.map((p: any) => ({ ...p, subscription: subMap.get(p.subscriptionId), plan: planMap.get(p.planId) }));
  }

  async getAnalytics() {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const revenueTodayAgg = await this.paymentModel.aggregate([
      { $match: { status: 'SUCCESS', testMode:false, paidAt: { $gte: today } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);

    const revenueToday = revenueTodayAgg[0]?.total || 0;
    const successfulPayments = await this.paymentModel.countDocuments({ status: 'SUCCESS', testMode:false });
    const failedPayments = await this.paymentModel.countDocuments({ status: 'FAILED', testMode:false });
    const activeSubscriptions = await this.subscriptionModel.countDocuments({ status: 'ACTIVE' });

    return { revenueToday, successfulPayments, failedPayments, activeSubscriptions };
  }
}
