import { Injectable, BadRequestException, UnauthorizedException, NotImplementedException } from '@nestjs/common';
import Razorpay from 'razorpay';
import { IPaymentProvider, CreatePaymentSessionParams, PaymentSessionResponse, VerifyPaymentParams, RefundPaymentParams } from '../interfaces/payment-provider.interface.js';
import { verifyHmac } from '../test-checkout.js';
import { gatewayMode } from '../live-checkout.js';

@Injectable()
export class RazorpayProvider implements IPaymentProvider {
  private ensureClient() {
    if (!gatewayMode()) throw new UnauthorizedException('Authorized Razorpay checkout is not configured.');
    return new Razorpay({key_id:(process.env.RAZORPAY_KEY_ID||'').trim(),key_secret:(process.env.RAZORPAY_KEY_SECRET||'').trim()});
  }
  async createSession(params: CreatePaymentSessionParams): Promise<PaymentSessionResponse> {
    const amount=Math.round(params.amount*100);
    if (![1200,1600,2000,29900,39900,49900].includes(amount)||params.currency!=='INR') throw new BadRequestException('Invalid checkout amount');
    const client=this.ensureClient();
    const order=await client.orders.create({amount,currency:'INR',receipt:params.receipt!});
    if (!order.id || Number(order.amount)!==amount || order.currency!=='INR') throw new BadRequestException('Gateway order mismatch');
    return {sessionId:order.id,url:''};
  }
  async verifyPayment(params: VerifyPaymentParams): Promise<boolean> {
    if(!gatewayMode()||!params.gatewayOrderId||!params.transactionId)return false;
    return verifyHmac((process.env.RAZORPAY_KEY_SECRET||'').trim(),params.gatewayOrderId+'|'+params.transactionId,params.signature);
  }
  async fetchCapturedPayment(paymentId:string) {
    if(!/^pay_[A-Za-z0-9]+$/.test(paymentId))throw new BadRequestException('Invalid payment reference');
    return this.ensureClient().payments.fetch(paymentId);
  }
  async fetchOrder(orderId:string) {
    if(!/^order_[A-Za-z0-9]+$/.test(orderId))throw new BadRequestException('Invalid order reference');
    return this.ensureClient().orders.fetch(orderId);
  }
  async refundPayment(_params:RefundPaymentParams):Promise<string>{throw new NotImplementedException('Refund is not supported in this test checkout.');}
}
