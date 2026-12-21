export { inr } from '../../../shared/pricing.js';

export const STATUS_LABEL = {
  placed: 'Order placed',
  proof_sent: 'Proof sent – awaiting approval',
  changes_requested: 'Changes requested',
  approved: 'Proof approved',
  printing: 'Printing',
  ready: 'Ready for dispatch',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export const PAYMENT_LABEL = {
  cod_pending: 'Cash on Delivery',
  advance_pending: 'Payment due',
  advance_paid: 'Part paid',
  paid: 'Fully paid',
  refunded: 'Refunded',
};

export const STATUS_STEPS = ['placed', 'proof_sent', 'approved', 'printing', 'ready', 'dispatched', 'delivered'];

export const fmtDate = (s) => {
  if (!s) return '';
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

export const startingPrice = (p) => {
  const slabs = p.slabs || [];
  return slabs.length ? Math.min(...slabs.map((s) => s.price)) : 0;
};

/** WhatsApp link; a 10-digit Indian mobile number gets the 91 country code added. */
export const waLink = (number, text) => {
  let n = String(number || '918847037612').replace(/\D/g, '');
  if (n.length === 10) n = `91${n}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(text || 'Hi YES Print, I need a printing quote.')}`;
};

/** "Dr. Ravinder Kumar" -> "Ravinder" (skips titles like Dr, CA, Adv, Mr, Mrs). */
const TITLES = /^(dr|mr|mrs|ms|miss|shri|smt|sh|er|adv|advocate|ca|cs|prof|capt|col|lt|sri|m\/s)\.?$/i;
export function firstName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const real = parts.find((w) => !TITLES.test(w));
  return real || parts[0] || 'You';
}
