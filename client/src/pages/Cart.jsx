import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore, cartPayload } from '../lib/store.jsx';
import { Icon, Thumb, ErrorBox, Field, Spinner } from '../components/ui.jsx';
import { inr } from '../lib/format.js';
import { DUE_LABEL } from '../../../shared/payplan.js';

/** One-line description of how an order will be paid. */
function planText(plan, online) {
  if (!plan) return '';
  if (plan.small) return online ? 'Pay online, or Cash on Delivery' : 'Cash on Delivery';
  return plan.stages.map((s) => `${inr(s.amount)} ${DUE_LABEL[s.due].toLowerCase()}`).join(' · ');
}

export function DesignSummary({ d }) {
  if (!d) return null;
  return d.mode === 'template' ? (
    <div className="meta"><b>Template:</b> {d.template_name}{d.logo_name || d.logo ? ' · logo attached' : ''}
      {d.details && <div style={{ whiteSpace: 'pre-line', marginTop: 2 }}>{d.details.length > 140 ? d.details.slice(0, 140) + '…' : d.details}</div>}
    </div>
  ) : (
    <div className="meta"><b>Own design:</b> {d.file_name || d.file?.name || 'file uploaded'}</div>
  );
}

const optionText = (lineOrItem) =>
  (lineOrItem.selections || []).filter((s) => s.price > 0 || true).map((s) => s.choice).join(' · ');

export function Cart() {
  const { cart, updateCartItem, removeFromCart, config } = useStore();
  const { navigate } = useRouter();
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cart.length) return setQuote(null);
    const t = setTimeout(() => {
      api('/api/cart/price', { method: 'POST', body: { items: cartPayload(cart) } })
        .then((q) => { setQuote(q); setError(''); })
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [cart]);

  if (!cart.length) {
    return (
      <div className="container empty" style={{ padding: '90px 20px' }}>
        <Icon name="cart" size={44} style={{ color: 'var(--brand-300)' }} />
        <h2 style={{ marginTop: 16 }}>Your cart is empty</h2>
        <p>Pick a product, choose a template or upload your design, and it will show up here.</p>
        <Link to="/products" className="btn btn-primary">Browse products</Link>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="two-col">
        <div>
          <h1 style={{ fontSize: '2rem' }}>Your cart</h1>
          <div className="card">
            {cart.map((item, idx) => {
              const line = quote?.lines?.[idx];
              return (
                <div key={item.key} className="cart-line">
                  <Thumb src={item.design?.template_image || item.image} name={item.name} category={item.category} />
                  <div>
                    <Link to={`/products/${item.slug}`} style={{ fontWeight: 700, color: 'var(--ink)' }}>{item.name}</Link>
                    {line && <div className="meta">{optionText(line)}</div>}
                    <DesignSummary d={item.design} />
                    <div className="row" style={{ marginTop: 10 }}>
                      <span className="small">Qty</span>
                      <input className="input" type="number" min="1" style={{ width: 110, padding: '7px 10px' }} value={item.qty}
                        onChange={(e) => updateCartItem(item.key, { qty: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} />
                      <button className="link-btn small" style={{ color: 'var(--red)' }} onClick={() => removeFromCart(item.key)}>Remove</button>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    {line ? (
                      <>
                        <div style={{ fontWeight: 700, color: 'var(--ink)' }}>{inr(line.line_total)}</div>
                        <div className="tiny muted">{inr(line.per_piece)} / pc</div>
                        {line.design_charge > 0 && <div className="tiny muted">incl. {inr(line.design_charge)} design handling</div>}
                      </>
                    ) : '…'}
                  </div>
                </div>
              );
            })}
          </div>
          <Link to="/products" className="small" style={{ display: 'inline-block', marginTop: 14 }}>← Continue shopping</Link>
        </div>
        <div className="card card-pad sticky-col">
          <h3>Order summary</h3>
          <ErrorBox error={error} />
          {!quote ? <Spinner /> : (
            <>
              <div className="kv"><span>Items</span><span>{inr(quote.totals.subtotal)}</span></div>
              {quote.totals.design_charges > 0 && <div className="kv"><span>Design handling</span><span>{inr(quote.totals.design_charges)}</span></div>}
              <div className="kv"><span>Shipping</span><span className="muted">at checkout</span></div>
              <div className="kv"><span>GST</span><span>{inr(quote.totals.gst)}</span></div>
              <div className="kv total"><span>Estimated total</span><span>{inr(quote.totals.total)}</span></div>
              <div className="info-box small" style={{ marginTop: 12 }}>
                <b>Payment:</b> {planText(quote.plan, config?.gateway?.enabled)}
              </div>
              <button className="btn btn-primary btn-lg btn-block" style={{ marginTop: 16 }} onClick={() => navigate('/checkout')} disabled={!!error}>
                Proceed to checkout
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

export function Checkout() {
  const { cart, user, authReady, clearCart, config } = useStore();
  const { navigate } = useRouter();
  const [addr, setAddr] = useState(null);
  const [notes, setNotes] = useState('');
  const [save, setSave] = useState(true);
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const online = !!config?.gateway?.enabled;
  const [payChoice, setPayChoice] = useState(online ? 'online' : 'cod');
  useEffect(() => setPayChoice(online ? 'online' : 'cod'), [online]);

  useEffect(() => {
    if (authReady && !user) navigate('/login?next=/checkout', { replace: true });
  }, [authReady, user]);
  useEffect(() => {
    if (user && !addr) setAddr(user.address || { name: user.name, phone: user.phone, line1: '', line2: '', city: '', state: '', pincode: '', company: '', gstin: '' });
  }, [user]);

  const pin = addr?.pincode || '';
  useEffect(() => {
    if (!cart.length) return;
    const t = setTimeout(() => {
      api('/api/cart/price', { method: 'POST', body: { items: cartPayload(cart), pincode: /^[1-9][0-9]{5}$/.test(pin) ? pin : undefined, pay_choice: payChoice } })
        .then((q) => { setQuote(q); setError(''); })
        .catch((e) => setError(e.message));
    }, 300);
    return () => clearTimeout(t);
  }, [cart, pin, payChoice]);

  if (!cart.length) return <div className="container empty"><h2>Your cart is empty</h2><Link to="/products">Browse products</Link></div>;
  if (!user || !addr) return <Spinner />;

  const set = (k) => (e) => setAddr((a) => ({ ...a, [k]: e.target.value }));

  async function place() {
    setError('');
    setBusy(true);
    try {
      const o = await api('/api/orders', { method: 'POST', body: { items: cartPayload(cart), address: addr, notes, save_address: save, pay_choice: payChoice } });
      clearCart();
      const payNow = online && o.payment_plan?.[0]?.due === 'order';
      navigate(`/account/orders/${o.order_no}?placed=1${payNow ? '&pay=1' : ''}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <div className="two-col">
        <div>
          <h1 style={{ fontSize: '2rem' }}>Checkout</h1>
          <div className="card card-pad">
            <h3>Delivery address</h3>
            <div className="grid g2" style={{ gap: 14 }}>
              <Field label="Full name *"><input className="input" value={addr.name || ''} onChange={set('name')} /></Field>
              <Field label="Mobile number *"><input className="input" value={addr.phone || ''} onChange={set('phone')} inputMode="tel" /></Field>
              <Field label="Clinic / firm / company (optional)"><input className="input" value={addr.company || ''} onChange={set('company')} /></Field>
              <Field label="GSTIN (optional, for GST invoice)"><input className="input" value={addr.gstin || ''} onChange={set('gstin')} style={{ textTransform: 'uppercase' }} /></Field>
            </div>
            <div className="stack" style={{ marginTop: 14 }}>
              <Field label="Address line 1 *"><input className="input" value={addr.line1 || ''} onChange={set('line1')} placeholder="Shop / SCO / house no., street" /></Field>
              <Field label="Address line 2"><input className="input" value={addr.line2 || ''} onChange={set('line2')} placeholder="Area, landmark" /></Field>
            </div>
            <div className="grid g3" style={{ gap: 14, marginTop: 14 }}>
              <Field label="Pincode *"><input className="input" value={addr.pincode || ''} onChange={set('pincode')} maxLength={6} inputMode="numeric" /></Field>
              <Field label="City *"><input className="input" value={addr.city || ''} onChange={set('city')} /></Field>
              <Field label="State *">
                <select className="input" value={addr.state || ''} onChange={set('state')}>
                  <option value="">Select state</option>
                  {STATES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </Field>
            </div>
            <label className="switch" style={{ marginTop: 14 }}><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Save this address for next time</label>
            <div style={{ marginTop: 16 }}>
              <Field label="Order notes (optional)"><textarea className="input" style={{ minHeight: 70 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery timing, anything else we should know" /></Field>
            </div>
          </div>

          <div className="card card-pad" style={{ marginTop: 18 }}>
            <h3>Items</h3>
            {cart.map((item, idx) => (
              <div key={item.key} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)', alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <b style={{ color: 'var(--ink)' }}>{item.name}</b> × {item.qty.toLocaleString('en-IN')}
                  <DesignSummary d={item.design} />
                </div>
                <div>{quote?.lines?.[idx] ? inr(quote.lines[idx].line_total) : ''}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card card-pad sticky-col">
          <h3>Payment summary</h3>
          {!quote ? <Spinner /> : (
            <>
              <div className="kv"><span>Items</span><span>{inr(quote.totals.subtotal)}</span></div>
              {quote.totals.design_charges > 0 && <div className="kv"><span>Design handling</span><span>{inr(quote.totals.design_charges)}</span></div>}
              <div className="kv">
                <span>Shipping{quote.shipping ? <span className="tiny muted"> · {quote.shipping.zone_name}{quote.shipping.days ? `, ${quote.shipping.days}` : ''}</span> : ''}</span>
                <span>{quote.shipping ? (quote.shipping.free ? 'Free' : inr(quote.shipping.amount)) : <span className="muted small">enter pincode</span>}</span>
              </div>
              <div className="kv"><span>GST ({config?.tax?.gst_percent}%)</span><span>{inr(quote.totals.gst)}</span></div>
              <div className="kv total"><span>Total</span><span>{inr(quote.totals.total)}</span></div>
              <h3 style={{ marginTop: 18 }}>How you'll pay</h3>
              {quote.plan.small ? (
                <div className="pay-choices">
                  {online && (
                    <label className={`pay-choice ${payChoice === 'online' ? 'on' : ''}`}>
                      <input type="radio" name="pay" checked={payChoice === 'online'} onChange={() => setPayChoice('online')} />
                      <span><b>Pay online now</b><small>UPI, cards, netbanking, wallets</small></span>
                      <Icon name="card" size={20} />
                    </label>
                  )}
                  <label className={`pay-choice ${payChoice === 'cod' ? 'on' : ''}`}>
                    <input type="radio" name="pay" checked={payChoice === 'cod'} onChange={() => setPayChoice('cod')} />
                    <span><b>Cash on Delivery</b><small>Pay {inr(quote.totals.total)} when it arrives</small></span>
                    <Icon name="truck" size={20} />
                  </label>
                </div>
              ) : (
                <div className="pay-plan">
                  {quote.plan.stages.map((st, i) => (
                    <div key={st.id} className="kv small">
                      <span><span className="pay-plan-no">{i + 1}</span>{st.label} <span className="muted">· {DUE_LABEL[st.due].toLowerCase()}</span></span>
                      <b>{inr(st.amount)}</b>
                    </div>
                  ))}
                  <div className="tiny muted" style={{ marginTop: 6 }}>
                    {online ? 'You can pay each part online from your order page — the first one right after placing the order. You can also pay the full amount at once.' : 'Our team will share UPI / bank details for each payment.'}
                  </div>
                </div>
              )}
            </>
          )}
          <ErrorBox error={error} />
          <button className="btn btn-primary btn-lg btn-block" style={{ marginTop: 16 }} onClick={place} disabled={busy || !quote || !quote.shipping}>
            {busy ? 'Placing order…' : quote && online && (quote.plan.small ? payChoice === 'online' : quote.plan.stages[0]?.due === 'order') ? `Place order & pay ${inr(quote.plan.stages[0].amount)}` : 'Place order'}
          </button>
          <p className="tiny muted center" style={{ marginTop: 10 }}>We'll send a digital proof to your account. Printing starts only after you approve it.</p>
        </div>
      </div>
    </div>
  );
}
