// Opens the Razorpay payment window for one payment stage (or 'all') of an order.
// Resolves with the updated order when paid, or null if the customer closed the window.
import { api } from './api.js';

let loading = null;
function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) {
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = res;
      s.onerror = () => {
        loading = null;
        rej(new Error('Could not open the payment window. Check your internet connection and try again.'));
      };
      document.body.appendChild(s);
    });
  }
  return loading;
}

export async function payOnline(orderNo, target) {
  const g = await api(`/api/orders/${orderNo}/pay`, { method: 'POST', body: { target } });
  await loadCheckout();
  return new Promise((resolve, reject) => {
    let settled = false;
    const rzp = new window.Razorpay({
      key: g.key,
      amount: g.amount,
      currency: g.currency,
      order_id: g.gateway_order_id,
      name: g.name,
      description: g.description,
      prefill: g.prefill,
      theme: { color: '#8e2b8c' },
      handler: async (r) => {
        settled = true;
        try {
          resolve(await api(`/api/orders/${orderNo}/pay/verify`, { method: 'POST', body: { gateway_order_id: r.razorpay_order_id || g.gateway_order_id, payment_id: r.razorpay_payment_id, signature: r.razorpay_signature } }));
        } catch (e) {
          reject(e);
        }
      },
      modal: { ondismiss: () => !settled && resolve(null), confirm_close: true },
    });
    rzp.on('payment.failed', (r) => {
      // the window stays open so the customer can try another method; just log it
      console.warn('Payment failed:', r?.error?.description);
    });
    rzp.open();
  });
}
