import React from 'react';
import { Button } from '@/components/ui/Button';
import { paymentsApi } from '@/services/api/apiClient';

declare global {
  interface Window {
    Razorpay: any;
  }
}

type Props = {
  planId: string;
  billingPeriod?: 'DAY' | 'MONTH';
  onSuccess?: (data: any) => void;
  onError?: (err: any) => void;
};

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) existing.remove();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    const timer = window.setTimeout(() => {
      s.remove();
      reject(new Error('Razorpay checkout did not load.'));
    }, 12000);
    s.onload = () => {
      clearTimeout(timer);
      if (window.Razorpay) resolve();
      else reject(new Error('Razorpay checkout is unavailable.'));
    };
    s.onerror = () => {
      clearTimeout(timer);
      s.remove();
      reject(new Error('Razorpay checkout is unavailable.'));
    };
    document.body.appendChild(s);
  });
}

export const RazorpayCheckout: React.FC<Props> = ({ planId, billingPeriod = 'MONTH', onSuccess, onError }) => {
  const handleClick = async () => {
    try {
      await loadScript('https://checkout.razorpay.com/v1/checkout.js');

      const successUrl = window.location.href;
      const cancelUrl = window.location.href;

      const order = await paymentsApi.createSession({
        planId,
        provider: 'RAZORPAY',
        billingPeriod,
        successUrl,
        cancelUrl,
      });

      const isTest = order.testMode === true;
      const keyPattern = isTest ? /^rzp_test_[A-Za-z0-9]+$/ : /^rzp_live_[A-Za-z0-9]+$/;
      if (
        !keyPattern.test(order.keyId || '') ||
        !/^order_[A-Za-z0-9]+$/.test(order.orderId || '') ||
        !Number.isSafeInteger(order.amount) ||
        order.currency !== 'INR'
      ) {
        throw new Error('Checkout configuration mismatch.');
      }

      const options = {
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        handler: async (response: any) => {
          try {
            const v = await paymentsApi.verifyRazorpay(response);
            const expectedStatus = isTest ? 'TEST_CAPTURED' : 'SUCCESS';
            if (!v || v.status !== expectedStatus || v.testMode !== isTest) {
              throw new Error('Verification failed');
            }
            onSuccess?.(v);
          } catch (err) {
            onError?.(err);
          }
        },
        modal: {
          ondismiss: () => onError?.({ message: 'Payment modal closed by user' }),
        },
        theme: { color: '#2f6bff' },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (resp: any) => {
        onError?.({ message: resp?.error?.description || 'Payment failed.' });
      });
      rzp.open();
    } catch (err) {
      onError?.(err);
    }
  };

  return (
    <Button
      variant="gradient"
      size="md"
      className="w-full h-12 rounded-xl shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30 transition-all duration-300"
      onClick={handleClick}
    >
      Buy / Unlock
    </Button>
  );
};

export default RazorpayCheckout;
