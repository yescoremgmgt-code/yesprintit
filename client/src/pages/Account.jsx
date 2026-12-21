import { useEffect, useState } from 'react';
import { PaymentStages } from '../components/Payments.jsx';
import { RateOrder } from '../components/Reviews.jsx';
import { api, downloadFile, APP_MODE } from '../lib/api.js';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore, takePendingAdd } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field, StatusBadge, PaymentBadge, Thumb } from '../components/ui.jsx';
import { inr, fmtDate, STATUS_STEPS, waLink } from '../lib/format.js';
import { DesignSummary } from './Cart.jsx';

export function Login({ register = false }) {
  const { login, user, addToCart, notify, config } = useStore();
  const { query, navigate } = useRouter();
  const next = query.get('next') || '/account';
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', login: '' });
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    // they tried to add something before having an account: put it in the cart now
    const pending = takePendingAdd();
    if (pending?.item) {
      addToCart(pending.item);
      notify(`${pending.item.name} added to cart`);
      return navigate(pending.goCheckout ? '/checkout' : '/cart', { replace: true });
    }
    navigate(next.startsWith('/') ? next : '/account', { replace: true });
  }, [user]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = register ? { name: f.name, phone: f.phone, email: f.email, password: f.password } : { login: f.login, password: f.password };
      const r = await api(register ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body });
      login(r.token, r.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <div className="container">
      <form className="card card-pad auth-box stack" onSubmit={submit}>
        <h1 style={{ fontSize: '1.7rem' }}>{register ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted small" style={{ marginTop: 0 }}>
          {register ? 'Your orders, cart and searches are saved to your account — on the app and the website.' : 'Log in with your mobile number (or email) and password.'}
        </p>
        {register ? (
          <>
            <Field label="Full name"><input className="input" value={f.name} onChange={set('name')} required autoComplete="name" /></Field>
            <Field label="Mobile number">
              <div className="input-prefix"><span>+91</span><input className="input" value={f.phone} onChange={set('phone')} required inputMode="numeric" maxLength={14} placeholder="10-digit mobile number" autoComplete="tel-national" /></div>
            </Field>
            <Field label="Email (optional)" hint="For order updates and GST invoices"><input className="input" type="email" value={f.email} onChange={set('email')} autoComplete="email" /></Field>
          </>
        ) : (
          <Field label="Mobile number or email">
            <input className="input" value={f.login} onChange={set('login')} required autoComplete="username" placeholder="e.g. 9876543210" />
          </Field>
        )}
        <Field label="Password" hint={register ? 'At least 8 characters' : null}>
          <div className="input-suffix-btn">
            <input className="input" type={show ? 'text' : 'password'} value={f.password} onChange={set('password')} required autoComplete={register ? 'new-password' : 'current-password'} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name="eye" size={18} /></button>
          </div>
        </Field>
        {!register && APP_MODE !== 'admin' && (
          <a className="small" style={{ alignSelf: 'flex-end', marginTop: -6 }} target="_blank" rel="noreferrer"
            href={waLink(config?.business?.whatsapp, 'Hi, I forgot my YES Print account password. My mobile number is: ')}>Forgot password?</a>
        )}
        <ErrorBox error={error} />
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Log in'}</button>
        {APP_MODE !== 'admin' && <p className="small center">
          {register ? <>Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></> : <>New to YES Print? <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></>}
        </p>}
      </form>
    </div>
  );
}

export function Account() {
  const { user, authReady, logout, setUser, notify } = useStore();
  const { navigate } = useRouter();
  const [orders, setOrders] = useState(null);
  const [tab, setTab] = useState('orders');
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authReady && !user) navigate('/login?next=/account', { replace: true });
    if (user) {
      api('/api/orders').then(setOrders).catch(() => setOrders([]));
      setForm({ name: user.name, phone: user.phone, current_password: '', new_password: '' });
    }
  }, [authReady, user?.id]);

  if (!user || !form) return <Spinner />;

  async function saveProfile(e) {
    e.preventDefault();
    setError('');
    try {
      const body = { name: form.name, phone: form.phone };
      if (form.new_password) Object.assign(body, { current_password: form.current_password, new_password: form.new_password });
      const u = await api('/api/auth/me', { method: 'PUT', body });
      setUser(u);
      setForm((f) => ({ ...f, current_password: '', new_password: '' }));
      notify('Profile saved');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container" style={{ padding: '40px 24px 80px' }}>
      <div className="row" style={{ marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: '2rem', marginBottom: 4 }}>Hi, {user.name.split(' ')[0]}</h1>
          <span className="muted small">{user.email}</span>
        </div>
        <div className="spacer" />
        {user.role === 'admin' && <Link to="/admin" className="btn btn-soft btn-sm">Admin panel</Link>}
        {user.role === 'designer' && <Link to="/admin/templates" className="btn btn-soft btn-sm">Templates portal</Link>}
        <button className="btn btn-outline btn-sm" onClick={() => { logout(); navigate('/'); }}><Icon name="logout" size={16} /> Log out</button>
      </div>
      <div className="tabs" style={{ maxWidth: 360 }}>
        <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}>My orders</button>
        <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Profile</button>
      </div>

      {tab === 'orders' ? (
        !orders ? <Spinner /> : orders.length === 0 ? (
          <div className="card empty">No orders yet. <Link to="/products">Start your first order →</Link></div>
        ) : (
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="click" onClick={() => navigate(`/account/orders/${o.order_no}`)}>
                    <td><b>{o.order_no}</b></td>
                    <td className="small">{fmtDate(o.created_at)}</td>
                    <td className="small">{o.items.map((i) => i.product_name).join(', ')}</td>
                    <td>{inr(o.total)}</td>
                    <td><StatusBadge status={o.status} /></td>
                    <td><PaymentBadge status={o.payment_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <form className="card card-pad stack" style={{ maxWidth: 520 }} onSubmit={saveProfile}>
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Mobile"><input className="input" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <h4 style={{ marginTop: 20 }}>Change password</h4>
          <Field label="Current password"><input className="input" type="password" value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} /></Field>
          <Field label="New password"><input className="input" type="password" value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} /></Field>
          <ErrorBox error={error} />
          <button className="btn btn-primary">Save</button>
        </form>
      )}
    </div>
  );
}

export function OrderDetail({ no }) {
  const { user, authReady, config, notify } = useStore();
  const { query, navigate } = useRouter();
  const [o, setO] = useState(null);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const [showChanges, setShowChanges] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (authReady && !user) navigate(`/login?next=/account/orders/${no}`, { replace: true });
    if (user) api(`/api/orders/${no}`).then(setO).catch((e) => setError(e.message));
  }, [authReady, user?.id, no]);

  if (error && !o) return <div className="container empty"><h2>{error}</h2><Link to="/account">My orders</Link></div>;
  if (!o) return <Spinner />;

  async function act(path, body) {
    setBusy(true);
    setError('');
    try {
      setO(await api(`/api/orders/${o.order_no}/${path}`, { method: 'POST', body }));
      setShowChanges(false);
      setComment('');
      notify('Updated');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const latestProof = o.proofs?.[o.proofs.length - 1];
  const stepIdx = STATUS_STEPS.indexOf(o.status === 'changes_requested' ? 'proof_sent' : o.status);
  const a = o.address;

  return (
    <div className="container" style={{ padding: '34px 24px 80px' }}>
      <Link to="/account" className="small">← My orders</Link>
      {query.get('placed') && (
        <div className="ok-box" style={{ margin: '16px 0' }}>
          <b>Thank you! Your order {o.order_no} is placed.</b> Our design team will prepare a proof and it will appear on this page for your approval.
        </div>
      )}
      <div className="row" style={{ margin: '14px 0 6px' }}>
        <h1 style={{ fontSize: '1.9rem', margin: 0 }}>Order {o.order_no}</h1>
        <StatusBadge status={o.status} />
        <PaymentBadge status={o.payment_status} />
        <div className="spacer" />
        <Link to={`/account/orders/${o.order_no}/invoice`} className="btn btn-outline btn-sm"><Icon name="receipt" size={16} /> Invoice</Link>
      </div>
      <div className="muted small">Placed {fmtDate(o.created_at)}</div>

      {o.status !== 'cancelled' && (
        <div className="steps-track">
          {['Placed', 'Proof', 'Approved', 'Printing', 'Ready', 'Dispatched', 'Delivered'].map((s, i) => (
            <div key={s} className={i <= stepIdx ? 'done' : ''}>{s}</div>
          ))}
        </div>
      )}

      <ErrorBox error={error} />

      {o.status === 'proof_sent' && latestProof && (
        <div className="warn-box" style={{ margin: '16px 0' }}>
          <div className="row">
            <div>
              <b>Your proof is ready (version {o.proofs.length}).</b>
              {latestProof.note && <div className="small">Note from our team: {latestProof.note}</div>}
            </div>
            <div className="spacer" />
            <button className="btn btn-outline btn-sm" onClick={() => downloadFile(latestProof.file_id, latestProof.name).catch((e) => setError(e.message))}>
              <Icon name="download" size={16} /> View proof
            </button>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act('proof', { action: 'approve' })}><Icon name="check" size={16} /> Approve &amp; print</button>
            <button className="btn btn-outline btn-sm" onClick={() => setShowChanges((s) => !s)}>Request changes</button>
          </div>
          {showChanges && (
            <div className="stack" style={{ marginTop: 12 }}>
              <textarea className="input" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Tell us exactly what to change…" />
              <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => act('proof', { action: 'changes', comment })}>Send changes</button>
            </div>
          )}
        </div>
      )}

      <div className="two-col" style={{ paddingTop: 20 }}>
        <div className="stack">
          <div className="card">
            {o.items.map((l, i) => (
              <div key={i} className="cart-line">
                <Thumb src={l.design?.template_image || l.image} name={l.product_name} />
                <div>
                  <b style={{ color: 'var(--ink)' }}>{l.product_name}</b> × {l.qty.toLocaleString('en-IN')}
                  <div className="meta">{l.selections.map((s) => s.choice).join(' · ')}</div>
                  <DesignSummary d={l.design} />
                  {l.design.mode === 'upload' && l.design.file && (
                    <button className="link-btn small" onClick={() => downloadFile(l.design.file.id, l.design.file.name)}>Download my file</button>
                  )}
                </div>
                <div style={{ textAlign: 'right', fontWeight: 700 }}>{inr(l.line_total)}</div>
              </div>
            ))}
          </div>
          <RateOrder order={o} />
          {o.proofs?.length > 0 && (
            <div className="card card-pad">
              <h3>Proofs</h3>
              {o.proofs.map((p, i) => (
                <div key={p.file_id} className="row small" style={{ padding: '6px 0' }}>
                  <Icon name="file" size={16} /> Version {i + 1} · {fmtDate(p.at)}
                  <button className="link-btn" onClick={() => downloadFile(p.file_id, p.name)}>Download</button>
                </div>
              ))}
            </div>
          )}
          <div className="card card-pad">
            <h3>Order history</h3>
            <ul className="timeline">
              {[...o.history].reverse().map((h, i) => (
                <li key={i}><b>{h.event}</b><div className="tiny muted">{fmtDate(h.at)}</div></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="stack order-side">
          <PaymentStages order={o} onPaid={setO} autoPay={!!query.get('placed') && !!query.get('pay')} />
          <div className="card card-pad">
            <h3>Order total</h3>
            <div className="kv"><span>Items</span><span>{inr(o.subtotal)}</span></div>
            {o.design_charges > 0 && <div className="kv"><span>Design handling</span><span>{inr(o.design_charges)}</span></div>}
            <div className="kv"><span>Shipping</span><span>{inr(o.shipping)}</span></div>
            <div className="kv"><span>GST</span><span>{inr(o.gst)}</span></div>
            <div className="kv total"><span>Total</span><span>{inr(o.total)}</span></div>
          </div>
          <div className="card card-pad small">
            <h3>Delivery to</h3>
            <b>{a.name}</b>{a.company ? ` · ${a.company}` : ''}<br />
            {a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />
            {a.city}, {a.state} – {a.pincode}<br />
            {a.phone}
            {o.tracking && <div className="info-box" style={{ marginTop: 12 }}><b>Tracking:</b> {o.tracking}</div>}
          </div>
          {['placed', 'proof_sent', 'changes_requested'].includes(o.status) && o.amount_paid === 0 && (
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => window.confirm('Cancel this order?') && act('cancel')}>Cancel order</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Printable GST invoice. Works for customers (own orders) and admin. */
export function Invoice({ no }) {
  const { config, user, authReady } = useStore();
  const { navigate } = useRouter();
  const [o, setO] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (authReady && !user) navigate(`/login?next=/account/orders/${no}/invoice`, { replace: true });
    if (user) api(`/api/orders/${no}`).then(setO).catch((e) => setError(e.message));
  }, [authReady, user?.id]);
  if (error) return <div className="container empty">{error}</div>;
  if (!o || !config) return <Spinner />;
  const b = config.business;
  const a = o.address;
  const pct = config.tax.gst_percent;
  const intra = /punjab/i.test(a.state || '') && /punjab/i.test(b.address || '');
  return (
    <div style={{ background: '#f6f2f6', padding: '10px 0 40px' }}>
      <div className="no-print container row" style={{ maxWidth: 860, paddingTop: 16 }}>
        <Link to={`/account/orders/${o.order_no}`} className="small">← Back to order</Link>
        <div className="spacer" />
        <button className="btn btn-primary btn-sm" onClick={() => window.print()}><Icon name="printer" size={16} /> Print / Save PDF</button>
      </div>
      <div className="invoice">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ margin: 0 }}>{b.name}™</h2>
            <div>{b.legal_name}</div>
            <div className="small">{b.address}</div>
            <div className="small">{(b.phones || []).join(', ')} · {b.email}</div>
            {b.gstin && <div className="small"><b>GSTIN:</b> {b.gstin}</div>}
          </div>
          <div className="spacer" />
          <div style={{ textAlign: 'right' }}>
            <h3 style={{ margin: 0, color: 'var(--brand)' }}>{b.gstin ? 'TAX INVOICE' : 'ORDER INVOICE'}</h3>
            <div><b>No:</b> {o.order_no}</div>
            <div><b>Date:</b> {fmtDate(o.created_at).split(',').slice(0, 2).join(',')}</div>
          </div>
        </div>
        <hr style={{ border: 0, borderTop: '1px solid #ddd', margin: '18px 0' }} />
        <div className="small">
          <b>Bill / Ship to:</b><br />
          {a.name}{a.company ? `, ${a.company}` : ''}<br />
          {a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} – {a.pincode}<br />
          Phone: {a.phone}{a.gstin ? ` · GSTIN: ${a.gstin}` : ''}
        </div>
        <table style={{ marginTop: 18 }}>
          <thead><tr><th>#</th><th>Description</th><th>HSN</th><th className="r">Qty</th><th className="r">Rate</th><th className="r">Amount</th></tr></thead>
          <tbody>
            {o.items.map((l, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{l.product_name}<div className="tiny muted">{l.selections.map((s) => s.choice).join(', ')}{l.design.mode === 'template' ? ` · ${l.design.template_name}` : ' · Customer design'}</div></td>
                <td>{l.hsn}</td>
                <td className="r">{l.qty}</td>
                <td className="r">{inr(l.per_piece)}</td>
                <td className="r">{inr(l.per_piece * l.qty)}</td>
              </tr>
            ))}
            {o.design_charges > 0 && <tr><td /><td colSpan={4}>Design handling charges</td><td className="r">{inr(o.design_charges)}</td></tr>}
            <tr><td /><td colSpan={4}>Shipping &amp; handling</td><td className="r">{inr(o.shipping)}</td></tr>
            {config.tax.prices_include_gst ? (
              <tr><td /><td colSpan={4}>GST included ({pct}%)</td><td className="r">{inr(o.gst)}</td></tr>
            ) : intra ? (
              <>
                <tr><td /><td colSpan={4}>CGST @ {pct / 2}%</td><td className="r">{inr(o.gst / 2)}</td></tr>
                <tr><td /><td colSpan={4}>SGST @ {pct / 2}%</td><td className="r">{inr(o.gst / 2)}</td></tr>
              </>
            ) : (
              <tr><td /><td colSpan={4}>IGST @ {pct}%</td><td className="r">{inr(o.gst)}</td></tr>
            )}
            <tr><th /><th colSpan={4}>Total</th><th className="r">{inr(o.total)}</th></tr>
            <tr><td /><td colSpan={4}>Amount received</td><td className="r">{inr(o.amount_paid)}</td></tr>
            <tr><td /><td colSpan={4}><b>Balance due</b></td><td className="r"><b>{inr(Math.max(0, o.total - o.amount_paid))}</b></td></tr>
          </tbody>
        </table>
        <p className="tiny muted" style={{ marginTop: 20 }}>This is a computer-generated invoice. Thank you for choosing {b.name} — Always Yes.</p>
      </div>
    </div>
  );
}
