import { Injectable, NotImplementedException } from '@nestjs/common';
import {IPaymentProvider,CreatePaymentSessionParams,VerifyPaymentParams,RefundPaymentParams,PaymentSessionResponse} from '../interfaces/payment-provider.interface.js';
@Injectable()
export class StripeProvider implements IPaymentProvider {
  async createSession(_p:CreatePaymentSessionParams):Promise<PaymentSessionResponse>{throw new NotImplementedException('Stripe checkout is not configured.');}
  async verifyPayment(_p:VerifyPaymentParams):Promise<boolean>{throw new NotImplementedException('Stripe verification is not configured.');}
  async refundPayment(_p:RefundPaymentParams):Promise<string>{throw new NotImplementedException('Stripe refund is not configured.');}
}
