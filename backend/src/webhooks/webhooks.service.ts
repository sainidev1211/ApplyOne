import { Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { CreditsService } from '../credits/credits.service.js';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Payment } from '../payments/schemas/payment.schema.js';
import { Subscription } from '../subscriptions/schemas/subscription.schema.js';
import { verifyHmac, settleTestCapture } from '../payments/test-checkout.js';
import { gatewayMode, settleLiveCapture, revokeRefundedCapture } from '../payments/live-checkout.js';
import { RazorpayProvider } from '../payments/providers/razorpay.provider.js';

@Injectable()
export class WebhooksService {
  constructor(
    private readonly prisma:PrismaService,
    private readonly subscriptionsService:SubscriptionsService,
    private readonly creditsService:CreditsService,
    @InjectModel(Payment.name) private paymentModel:Model<Payment>,
    @InjectModel(Subscription.name) private subscriptionModel:Model<Subscription>,
    private readonly razorpayProvider:RazorpayProvider,
  ) {}
  async handleStripeWebhook(_body:any,_signature:string,_rawBody?:Buffer) {
    throw new UnauthorizedException('Stripe processing is disabled.');
  }
  async handleRazorpayWebhook(_body:any,signature:string,rawBody?:Buffer) {
    const mode=gatewayMode();
    if(!mode||!rawBody||!verifyHmac((process.env.RAZORPAY_WEBHOOK_SECRET||'').trim(),rawBody,signature))throw new UnauthorizedException('Webhook verification failed');
    // Parse exactly the signed bytes, not a different request body.
    let body:any;try{body=JSON.parse(rawBody.toString('utf8'));}catch{throw new BadRequestException('Invalid webhook body');}
    if(body.event==='refund.processed'&&mode==='LIVE'){
      const paymentId=body.payload?.refund?.entity?.payment_id;
      const capture=await this.razorpayProvider.fetchCapturedPayment(paymentId);
      if(!capture||capture.id!==paymentId||!capture.amount_refunded)throw new BadRequestException('Refund not confirmed by gateway.');
      const processed=await revokeRefundedCapture(this.paymentModel,this.subscriptionModel,paymentId,capture.order_id);
      return {received:true,processed};
    }
    if(body.event!=='payment.captured'&&body.event!=='order.paid')return {received:true,processed:false};
    const entity=body.payload?.payment?.entity;
    if(!entity?.id||!entity?.order_id)throw new BadRequestException('Missing payment details');
    const record=await this.paymentModel.findOne({razorpayOrderId:entity.order_id,testMode:mode==='TEST'}).lean();
    if(!record)return {received:true,processed:false};
    // A delayed capture event for an already refunded transaction is
    // terminal; do not retry fulfillment or resurrect its paid access.
    if(mode==='LIVE'&&record.status==='REFUNDED'&&record.razorpayPaymentId===entity.id) {
      const processed=await revokeRefundedCapture(this.paymentModel,this.subscriptionModel,entity.id,entity.order_id);
      return {received:true,processed,testMode:false};
    }
    if(mode==='TEST'){
      if(!(await settleTestCapture(this.paymentModel,record,entity)))throw new BadRequestException('Capture evidence does not match test payment.');
      return {received:true,processed:true,testMode:true};
    }
    // Re-fetch current provider state rather than trusting a historical event snapshot.
    const [capture,order]=await Promise.all([this.razorpayProvider.fetchCapturedPayment(entity.id),this.razorpayProvider.fetchOrder(entity.order_id)]);
    if(!(await settleLiveCapture(this.paymentModel,this.subscriptionModel,record,capture,order)))throw new BadRequestException('Live capture evidence is not confirmed.');
    return {received:true,processed:true,testMode:false};
  }
}
