import {
  Controller,
  Post,
  Body,
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
  UseGuards,
  Request,
} from '@nestjs/common';
import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RazorpayProvider } from './providers/razorpay.provider.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Payment } from './schemas/payment.schema.js';
import { Subscription } from '../subscriptions/schemas/subscription.schema.js';
import { Plan } from '../plans/schemas/plan.schema.js';
import { settleTestCapture } from './test-checkout.js';
import { gatewayMode, settleLiveCapture } from './live-checkout.js';

class VerifyDto {
  @ApiProperty()
  @IsString()
  razorpay_payment_id: string;

  @ApiProperty()
  @IsString()
  razorpay_order_id: string;

  @ApiProperty()
  @IsString()
  razorpay_signature: string;
}

@ApiTags('Razorpay')
@Controller('razorpay')
export class RazorpayController {
  constructor(
    private readonly razorpayProvider: RazorpayProvider,
    @InjectModel(Payment.name) private paymentModel: Model<Payment>,
    @InjectModel(Subscription.name) private subscriptionModel: Model<Subscription>,
    @InjectModel(Plan.name) private planModel: Model<Plan>,
  ) {}

  @Post('verify-payment')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Verify Razorpay signature and activate subscription' })
  async verify(@Request() req: any, @Body() dto: VerifyDto) {
    const mode=gatewayMode();
    if(!mode)throw new ForbiddenException('Checkout is not configured.');
    const testMode=mode==='TEST';
    if(req.user.role!=='USER')throw new ForbiddenException('Candidate account required.');
    if(!/^order_[A-Za-z0-9]+$/.test(dto.razorpay_order_id)||!/^pay_[A-Za-z0-9]+$/.test(dto.razorpay_payment_id))throw new BadRequestException('Invalid gateway identifiers');
    const payment=await this.paymentModel.findOne({razorpayOrderId:dto.razorpay_order_id,userId:req.user.id,testMode}).lean();
    if(!payment)throw new BadRequestException('Payment record not found');
    if(!(await this.razorpayProvider.verifyPayment({gatewayOrderId:payment.razorpayOrderId,transactionId:dto.razorpay_payment_id,signature:dto.razorpay_signature})))throw new UnauthorizedException('Payment signature verification failed.');
    const entity=await this.razorpayProvider.fetchCapturedPayment(dto.razorpay_payment_id);
    if(testMode){
      if(!(await settleTestCapture(this.paymentModel,payment,entity)))throw new BadRequestException('Test capture is not confirmed.');
      return {status:'TEST_CAPTURED',testMode:true};
    }
    const order=await this.razorpayProvider.fetchOrder(dto.razorpay_order_id);
    if(!(await settleLiveCapture(this.paymentModel,this.subscriptionModel,payment,entity,order)))throw new BadRequestException('Captured payment and exact order are not confirmed. Refresh payment history later.');
    return {status:'SUCCESS',testMode:false,subscriptionId:payment.id};
  }
}
