// Payment stages for an order — shared by the server and the website.
//
// Every order has a list of stages, for example:
//   [ { id: 's1', label: 'First payment (advance)', amount: 6000, due: 'order',    paid: 6000 },
//     { id: 's2', label: 'Second payment',          amount: 3000, due: 'approval', paid: 0 },
//     { id: 's3', label: 'Final payment',           amount: 3000, due: 'dispatch', paid: 0 } ]
//
// "due" says when the stage must be paid. The admin can also request any stage early.

import { round2 } from './pricing.js';

export const DUE_LABEL = {
  order: 'At order',
  approval: 'After proof approval',
  dispatch: 'Before dispatch',
  delivery: 'On delivery',
  manual: 'When we request it',
};

// order statuses after which a stage becomes payable
const DUE_AFTER = {
  approval: ['approved', 'printing', 'ready', 'dispatched', 'delivered'],
  dispatch: ['ready', 'dispatched', 'delivered'],
  delivery: ['dispatched', 'delivered'],
};

export const stageLeft = (s) => Math.max(0, round2(Number(s.amount) - Number(s.paid || 0)));

export function stageIsDue(s, status) {
  if (s.requested_at || s.due === 'order') return true;
  if (s.due === 'manual') return false;
  return (DUE_AFTER[s.due] || []).includes(status);
}

/** Default plan for an order with this total. choice: 'cod' | 'online' (only used for small orders). */
export function buildPlan(total, payment = {}, choice = 'cod') {
  total = round2(total);
  const codLimit = Number(payment.cod_limit || 0);
  if (total <= codLimit) {
    if (choice === 'online') return { mode: 'online', small: true, stages: [{ id: 's1', label: 'Full payment', amount: total, due: 'order', paid: 0 }] };
    return { mode: 'cod', small: true, stages: [{ id: 's1', label: 'Cash on delivery', amount: total, due: 'delivery', paid: 0 }] };
  }
  let cfg = Array.isArray(payment.stages) && payment.stages.length ? payment.stages : null;
  if (!cfg) {
    const adv = Number(payment.advance_percent ?? 50);
    cfg = [
      { label: 'First payment (advance)', percent: adv, due: 'order' },
      { label: 'Final payment', percent: 100 - adv, due: 'dispatch' },
    ];
  }
  const stages = [];
  let used = 0;
  cfg.forEach((c, i) => {
    const last = i === cfg.length - 1;
    const amount = last ? round2(total - used) : Math.min(round2(total - used), Math.ceil((total * Number(c.percent || 0)) / 100));
    used = round2(used + amount);
    if (amount > 0) stages.push({ id: `s${stages.length + 1}`, label: c.label || `Payment ${i + 1}`, amount, due: DUE_LABEL[c.due] ? c.due : 'manual', paid: 0 });
  });
  return { mode: 'staged', small: false, stages };
}

/** Orders placed before payment stages existed. */
export function legacyPlan(o) {
  const total = round2(o.total);
  let stages;
  if (o.payment_mode === 'cod') stages = [{ id: 's1', label: 'Cash on delivery', amount: total, due: 'delivery', paid: 0 }];
  else {
    const adv = Math.min(total, round2(o.advance_due || 0));
    stages = [{ id: 's1', label: 'First payment (advance)', amount: adv, due: 'order', paid: 0 }];
    if (total - adv > 0) stages.push({ id: 's2', label: 'Final payment', amount: round2(total - adv), due: 'dispatch', paid: 0 });
  }
  return applyAmount(stages, o.amount_paid || 0);
}

/** Add a received amount to the stages, starting from stage `fromId` (or the first unpaid one). */
export function applyAmount(stages, amount, fromId) {
  const out = stages.map((s) => ({ ...s, paid: round2(s.paid || 0) }));
  let left = round2(amount);
  const start = Math.max(0, out.findIndex((s) => s.id === fromId));
  const order = [...out.slice(start), ...out.slice(0, start)];
  for (const s of order) {
    if (left <= 0) break;
    const take = Math.min(left, stageLeft(s));
    s.paid = round2(s.paid + take);
    left = round2(left - take);
  }
  if (left > 0 && out.length) out[out.length - 1].paid = round2(out[out.length - 1].paid + left); // over-payment stays visible
  return out;
}

export function planTotals(stages, status) {
  const paid = round2(stages.reduce((t, s) => t + Number(s.paid || 0), 0));
  const left = round2(stages.reduce((t, s) => t + stageLeft(s), 0));
  const dueNow = round2(stages.filter((s) => stageIsDue(s, status)).reduce((t, s) => t + stageLeft(s), 0));
  return { paid, left, dueNow };
}

/** Payment status shown on badges. */
export function paymentStatusOf(stages, mode) {
  const { paid, left } = planTotals(stages, '');
  if (left <= 0) return 'paid';
  if (paid > 0) return 'advance_paid';
  return mode === 'cod' ? 'cod_pending' : 'advance_pending';
}
