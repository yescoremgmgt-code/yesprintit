// Payment stages — customer view (pay online) and admin view (record, request, edit stages).
import { useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Icon, Field } from './ui.jsx';
import { inr, fmtDate, waLink } from '../lib/format.js';
import { payOnline } from '../lib/pay.js';
import { DUE_LABEL, stageIsDue, stageLeft, planTotals } from '../../../shared/payplan.js';

const METHOD_LABEL = { razorpay: 'Online', cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', other: 'Other' };
const payMethod = (p) => (p.method === 'razorpay' ? `Online${p.pay_method ? ` · ${p.pay_method.toUpperCase()}` : ''}` : METHOD_LABEL[p.method] || p.method);

function StageRow({ s, status, children }) {
  const left = stageLeft(s);
  const due = stageIsDue(s, status);
  const state = left <= 0 ? 'paid' : due ? 'due' : 'later';
  return (
    <div className={`pstage pstage-${state}`}>
      <span className="pstage-dot">{state === 'paid' ? <Icon name="check" size={14} stroke={3} /> : null}</span>
      <div className="pstage-main">
        <div className="pstage-top">
          <b>{s.label}</b>
          <span className="pstage-amt">{inr(s.amount)}</span>
        </div>
        <div className="pstage-sub">
          {state === 'paid' ? 'Paid' : s.paid > 0 ? `${inr(s.paid)} paid · ${inr(left)} left` : state === 'due' ? (s.requested_at ? 'Requested — due now' : 'Due now') : DUE_LABEL[s.due] || ''}
          {state !== 'paid' && state === 'due' && s.due !== 'order' && !s.requested_at ? ` · ${DUE_LABEL[s.due]}` : ''}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Customer: stages with Pay buttons. */
export function PaymentStages({ order, onPaid, autoPay }) {
  const { config, notify } = useStore();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const o = order;
  const stages = o.payment_plan || [];
  const t = planTotals(stages, o.status);
  const online = !!config?.gateway?.enabled;
  const closed = o.status === 'cancelled' || o.payment_status === 'refunded';
  const unpaid = stages.filter((s) => stageLeft(s) > 0);

  async function pay(target) {
    setError('');
    setBusy(target);
    try {
      const updated = await payOnline(o.order_no, target);
      if (updated) {
        onPaid(updated);
        notify('Payment received — thank you!');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }
  // right after checkout: open the payment window once for the first stage
  const [auto] = useState(autoPay);
  if (auto && online && !closed && !busy && !error && !PaymentStages.done?.[o.order_no]) {
    PaymentStages.done = { ...(PaymentStages.done || {}), [o.order_no]: true };
    const first = unpaid.find((s) => stageIsDue(s, o.status) && s.due !== 'delivery');
    if (first) setTimeout(() => pay(first.id), 50);
  }

  return (
    <div className="card card-pad pay-card" id="payments">
      <div className="row" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>Payments</h3>
        <div className="spacer" />
        <span className="small muted">{inr(t.paid)} of {inr(o.total)} paid</span>
      </div>
      <div className="pay-progress"><i style={{ width: `${o.total ? Math.min(100, (t.paid / o.total) * 100) : 0}%` }} /></div>
      {stages.map((s) => {
        const left = stageLeft(s);
        const canPay = online && !closed && left > 0;
        const dueNow = stageIsDue(s, o.status);
        return (
          <StageRow key={s.id} s={s} status={o.status}>
            {canPay && (dueNow || s.due !== 'delivery') && (
              <button className={`btn btn-sm ${dueNow ? 'btn-primary' : 'btn-outline'}`} disabled={!!busy} onClick={() => pay(s.id)}>
                {busy === s.id ? 'Opening…' : dueNow ? `Pay ${inr(left)}` : `Pay early ${inr(left)}`}
              </button>
            )}
          </StageRow>
        );
      })}
      {online && !closed && unpaid.length > 1 && (
        <button className="btn btn-soft btn-block" style={{ marginTop: 10 }} disabled={!!busy} onClick={() => pay('all')}>
          {busy === 'all' ? 'Opening…' : `Pay full balance ${inr(t.left)}`}
        </button>
      )}
      {!online && !closed && t.dueNow > 0 && (
        <a className="btn btn-wa btn-block" style={{ marginTop: 10 }} target="_blank" rel="noreferrer"
          href={waLink(config?.business?.whatsapp, `Hi, I want to pay ${inr(t.dueNow)} for order ${o.order_no}. Please share UPI / bank details.`)}>
          <Icon name="chat" size={16} /> Get UPI / bank details
        </a>
      )}
      {online && !closed && t.left > 0 && <div className="tiny muted center" style={{ marginTop: 8 }}>UPI · Cards · Netbanking · Wallets — secured by Razorpay</div>}
      {error && <div className="error-box small" style={{ marginTop: 10 }}>{error}</div>}
      {o.payments?.length > 0 && (
        <div className="pay-history">
          <div className="small" style={{ fontWeight: 700, margin: '12px 0 4px' }}>Payments received</div>
          {o.payments.map((p) => (
            <div key={p.id} className="kv small"><span>{fmtDate(p.paid_at || p.created_at)} · {payMethod(p)}</span><span>{inr(p.amount)}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

const DUE_OPTIONS = Object.entries(DUE_LABEL);

/** Admin: record money received, request a stage, change stages, check online payments. */
export function AdminPayments({ order, onChange }) {
  const { notify } = useStore();
  const o = order;
  const stages = o.payment_plan || [];
  const t = planTotals(stages, o.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rec, setRec] = useState(null);
  const [edit, setEdit] = useState(null);

  async function act(body, msg) {
    setBusy(true);
    setError('');
    try {
      onChange(await api(`/api/admin/orders/${o.order_no}/payments`, { method: 'POST', body }));
      if (msg) notify(msg);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const firstUnpaid = stages.find((s) => stageLeft(s) > 0);
  const editSum = edit ? Math.round(edit.reduce((x, s) => x + Number(s.amount || 0), 0) * 100) / 100 : 0;

  return (
    <div className="card card-pad stack pay-card">
      <div className="row">
        <h3 style={{ margin: 0 }}>Payments</h3>
        <div className="spacer" />
        <span className="small"><b>{inr(t.paid)}</b> received · <b>{inr(t.left)}</b> left</span>
      </div>
      <div className="pay-progress"><i style={{ width: `${o.total ? Math.min(100, (t.paid / o.total) * 100) : 0}%` }} /></div>
      {error && <div className="error-box small">{error}</div>}

      {!edit && stages.map((s) => (
        <StageRow key={s.id} s={s} status={o.status}>
          {stageLeft(s) > 0 && (
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => setRec({ stage_id: s.id, amount: stageLeft(s), method: 'upi', reference: '' })}>Record payment</button>
              {!stageIsDue(s, o.status) && <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => act({ action: 'request', stage_id: s.id }, 'Customer can now see this payment as due')}>Request now</button>}
            </div>
          )}
        </StageRow>
      ))}

      {rec && (
        <div className="pay-form stack">
          <b className="small">Record money received</b>
          <div className="grid g2" style={{ gap: 10 }}>
            <Field label="Amount (₹)"><input className="input" type="number" min="1" value={rec.amount} onChange={(e) => setRec({ ...rec, amount: e.target.value })} /></Field>
            <Field label="How">
              <select className="input" value={rec.method} onChange={(e) => setRec({ ...rec, method: e.target.value })}>
                {['upi', 'cash', 'bank', 'cheque', 'other'].map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
              </select>
            </Field>
          </div>
          <Field label="For">
            <select className="input" value={rec.stage_id} onChange={(e) => setRec({ ...rec, stage_id: e.target.value })}>
              {stages.filter((s) => stageLeft(s) > 0).map((s) => <option key={s.id} value={s.id}>{s.label} ({inr(stageLeft(s))} left)</option>)}
            </select>
          </Field>
          <Field label="Reference (UTR / receipt no.)"><input className="input" value={rec.reference} onChange={(e) => setRec({ ...rec, reference: e.target.value })} /></Field>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={async () => (await act({ action: 'record', ...rec, amount: Number(rec.amount) }, 'Payment recorded')) && setRec(null)}>Save</button>
            <button className="btn btn-outline btn-sm" onClick={() => setRec(null)}>Cancel</button>
          </div>
        </div>
      )}

      {edit && (
        <div className="pay-form stack">
          <b className="small">Change payment stages</b>
          {edit.map((s, i) => (
            <div key={s.id || `n${i}`} className="pay-edit-row">
              <input className="input" value={s.label} placeholder="Name, e.g. Second payment" onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input className="input" type="number" min="0" value={s.amount} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
              <select className="input" value={s.due} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, due: e.target.value } : x)))}>
                {DUE_OPTIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="icon-btn-sm danger" disabled={(s.paid || 0) > 0} title={(s.paid || 0) > 0 ? 'Money received — cannot remove' : 'Remove'} onClick={() => setEdit(edit.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
            </div>
          ))}
          <button className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit([...edit, { label: `Payment ${edit.length + 1}`, amount: 0, due: 'manual', paid: 0 }])}>+ Add stage</button>
          <div className={`small ${Math.abs(editSum - o.total) > 0.01 ? 'err-text' : ''}`}>
            Stages add up to <b>{inr(editSum)}</b> — order total <b>{inr(o.total)}</b>
            {Math.abs(editSum - o.total) > 0.01 ? ` (${editSum > o.total ? 'over' : 'short'} by ${inr(Math.abs(editSum - o.total))})` : ' ✓'}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={busy || Math.abs(editSum - o.total) > 0.01}
              onClick={async () => (await act({ action: 'plan', stages: edit.map((s) => ({ ...s, amount: Number(s.amount) })) }, 'Payment stages saved')) && setEdit(null)}>Save stages</button>
            <button className="btn btn-outline btn-sm" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}

      {!edit && !rec && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={() => setEdit(stages.map((s) => ({ ...s })))}><Icon name="layers" size={14} /> Change stages</button>
          {firstUnpaid && <button className="btn btn-outline btn-sm" onClick={() => setRec({ stage_id: firstUnpaid.id, amount: t.left, method: 'upi', reference: '' })}>Record full balance</button>}
          <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => act({ action: 'check' }, 'Checked with Razorpay')} title="Look for online payments the customer made but that did not come back to the store">Check online payments</button>
          <label className="switch small" style={{ marginLeft: 'auto' }}>
            <input type="checkbox" checked={o.payment_status === 'refunded'} onChange={(e) => window.confirm(e.target.checked ? 'Mark this order as refunded? (Make the actual refund in the Razorpay dashboard or by bank.)' : 'Remove the refunded mark?') && act({ action: 'refunded', value: e.target.checked })} /> Refunded
          </label>
        </div>
      )}

      {o.payments?.length > 0 && (
        <div className="pay-history">
          <div className="small" style={{ fontWeight: 700, margin: '6px 0 4px' }}>Received</div>
          {o.payments.map((p) => (
            <div key={p.id} className="kv small">
              <span>{fmtDate(p.paid_at || p.created_at)} · {payMethod(p)}{p.gateway_payment_id || p.reference ? <span className="muted"> · {p.gateway_payment_id || p.reference}</span> : null}{p.created_by && p.method !== 'razorpay' ? <span className="muted"> · by {p.created_by}</span> : null}</span>
              <span>{inr(p.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
