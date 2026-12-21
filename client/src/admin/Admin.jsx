import { useEffect, useState } from 'react';
import { AdminPayments } from '../components/Payments.jsx';
import { stageIsDue, stageLeft } from '../../../shared/payplan.js';
import { api, downloadFile, uploadFile, APP_MODE } from '../lib/api.js';
import { Link, useRouter, matchPath } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field, StatusBadge, PaymentBadge, Thumb } from '../components/ui.jsx';
import { inr, fmtDate, fmtSize, STATUS_LABEL, PAYMENT_LABEL, startingPrice, waLink } from '../lib/format.js';
import { ProductForm } from './Catalog.jsx';
import { TemplatesAdmin } from './Templates.jsx';
import { TeamAdmin } from './Team.jsx';
import { CategoriesAdmin } from './Categories.jsx';
import { SettingsAdmin } from './Settings.jsx';
import { HomepageAdmin, ReviewsAdmin } from './Homepage.jsx';

export default function Admin() {
  const { user, authReady, logout } = useStore();
  const { path, navigate } = useRouter();
  const [pending, setPending] = useState(0);
  const isAdmin = user?.role === 'admin';
  const isDesigner = user?.role === 'designer';

  useEffect(() => {
    if (authReady && !user) navigate('/login?next=/admin', { replace: true });
  }, [authReady, user]);
  // designers only have the template portal
  useEffect(() => {
    if (isDesigner && !path.startsWith('/admin/templates')) navigate('/admin/templates', { replace: true });
  }, [isDesigner, path]);
  // badge: templates waiting for approval
  useEffect(() => {
    if (isAdmin) api('/api/admin/stats').then((s) => setPending(s.pendingTemplates || 0)).catch(() => {});
  }, [isAdmin, path]);

  if (!authReady || !user) return <Spinner />;
  if (!isAdmin && !isDesigner) {
    return (
      <div className="container empty">
        <h2>Admin access only</h2>
        <p>This account is not an admin account.</p>
        <button className="btn btn-primary" onClick={() => { logout(); navigate('/login?next=/admin'); }}>Log in with another account</button>
      </div>
    );
  }

  let page;
  let m;
  if ((m = matchPath('/admin/orders/:no', path))) page = <OrderAdmin no={m.no} />;
  else if (matchPath('/admin/orders', path)) page = <OrdersAdmin />;
  else if ((m = matchPath('/admin/products/:id', path))) page = <ProductForm id={m.id} />;
  else if (matchPath('/admin/products', path)) page = <ProductsAdmin />;
  else if (matchPath('/admin/templates', path)) page = <TemplatesAdmin />;
  else if (matchPath('/admin/customers', path)) page = <CustomersAdmin />;
  else if (matchPath('/admin/team', path)) page = <TeamAdmin />;
  else if (matchPath('/admin/categories', path)) page = <CategoriesAdmin />;
  else if (matchPath('/admin/settings', path)) page = <SettingsAdmin />;
  else if (matchPath('/admin/homepage', path)) page = <HomepageAdmin />;
  else if (matchPath('/admin/reviews', path)) page = <ReviewsAdmin />;
  else page = isDesigner ? <TemplatesAdmin /> : <Dashboard />;

  const nav = isDesigner
    ? [['/admin/templates', 'image', 'My templates']]
    : [
        ['/admin', 'grid', 'Dashboard'],
        ['/admin/orders', 'box', 'Orders'],
        ['/admin/homepage', 'image', 'Homepage'],
        ['/admin/categories', 'tag', 'Categories'],
        ['/admin/products', 'layers', 'Products'],
        ['/admin/templates', 'image', 'Templates', pending],
        ['/admin/reviews', 'star', 'Reviews'],
        ['/admin/customers', 'users', 'Customers'],
        ['/admin/team', 'user', 'Team'],
        ['/admin/settings', 'settings', 'Settings'],
      ];
  return (
    <div className="admin">
      <aside className="admin-side">
        <div className="admin-brand" style={{ padding: '4px 10px 20px', color: '#fff' }}>
          <div style={{ fontFamily: 'var(--font-head)', fontWeight: 700, fontSize: '1.1rem' }}>YES Print</div>
          <div className="tiny" style={{ color: 'var(--brand-300)' }}>{isDesigner ? `Designer · ${user.name}` : 'Store admin'}</div>
        </div>
        {nav.map(([to, icon, label, badge]) => (
          <Link key={to} to={to} className={(to === '/admin' ? path === '/admin' : path.startsWith(to)) ? 'active' : ''}>
            <Icon name={icon} size={18} /> {label}
            {badge > 0 && <span className="nav-badge">{badge}</span>}
          </Link>
        ))}
        <div className="admin-gap" style={{ height: 20 }} />
        {APP_MODE !== 'admin' && <Link to="/"><Icon name="back" size={18} /> View store</Link>}
        <a href="/" onClick={(e) => { e.preventDefault(); logout(); navigate(APP_MODE === 'admin' ? '/login?next=/admin' : '/'); }}><Icon name="logout" size={18} /> Log out</a>
      </aside>
      <main className="admin-main">{page}</main>
    </div>
  );
}

function Dashboard() {
  const [s, setS] = useState(null);
  const { navigate } = useRouter();
  useEffect(() => {
    api('/api/admin/stats').then(setS);
  }, []);
  if (!s) return <Spinner />;
  const b = s.byStatus;
  const cards = [
    ['Orders today', s.today.n, inr(s.today.total)],
    ['Waiting for proof', b.placed || 0, 'new orders to design'],
    ['Changes requested', b.changes_requested || 0, 'revise & resend proof'],
    ['Approved – ready to print', b.approved || 0, ''],
    ['Advance pending', s.advancePending, 'collect before printing'],
    ['Templates to approve', s.pendingTemplates || 0, 'uploaded by designers', '/admin/templates'],
    ['In printing', b.printing || 0, ''],
    ['Total order value', inr(s.revenue), `${s.orders} orders`],
    ['Collected', inr(s.collected), `${s.customers} customers`],
  ];
  return (
    <>
      <h1>Dashboard</h1>
      <div className="grid stats">
        {cards.map(([l, v, sub, to]) => (
          <div key={l} className="stat" style={to ? { cursor: 'pointer' } : undefined} onClick={to ? () => navigate(to) : undefined}>
            <div className="l">{l}</div><div className="v">{v}</div><div className="tiny muted">{sub}</div>
          </div>
        ))}
      </div>
      <div className="row"><h3 style={{ margin: 0 }}>Recent orders</h3><div className="spacer" /><Link to="/admin/orders">All orders →</Link></div>
      <OrdersTable orders={s.recent} onOpen={(o) => navigate(`/admin/orders/${o.order_no}`)} />
    </>
  );
}

function OrdersTable({ orders, onOpen }) {
  if (!orders.length) return <div className="card empty">No orders yet.</div>;
  return (
    <>
    <div className="mob-only" style={{ marginTop: 12 }}>
      {orders.map((o) => (
        <div key={o.id} className="card order-card" onClick={() => onOpen(o)}>
          <div className="row"><b>{o.order_no}</b><div className="spacer" /><b>{inr(o.total)}</b></div>
          <div className="small">{o.customer_name}{o.address?.city ? ` · ${o.address.city}` : ''}</div>
          <div className="tiny muted">{o.items.map((i) => `${i.product_name} ×${i.qty}`).join(', ')} · {fmtDate(o.created_at)}</div>
          <div className="row" style={{ gap: 6, marginTop: 8 }}><StatusBadge status={o.status} /><PaymentBadge status={o.payment_status} /></div>
        </div>
      ))}
    </div>
    <div className="card table-wrap desk-only" style={{ marginTop: 12 }}>
      <table className="table">
        <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Payment</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id} className="click" onClick={() => onOpen(o)}>
              <td><b>{o.order_no}</b></td>
              <td className="small">{fmtDate(o.created_at)}</td>
              <td className="small">{o.customer_name}<div className="tiny muted">{o.address?.city}</div></td>
              <td className="small">{o.items.map((i) => `${i.product_name} ×${i.qty}`).join(', ')}</td>
              <td>{inr(o.total)}</td>
              <td><StatusBadge status={o.status} /></td>
              <td><PaymentBadge status={o.payment_status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function OrdersAdmin() {
  const { navigate, query } = useRouter();
  const [orders, setOrders] = useState(null);
  const [q, setQ] = useState('');
  const status = query.get('status') || '';
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (status) p.set('status', status);
      if (q) p.set('q', q);
      api(`/api/admin/orders?${p}`).then(setOrders);
    }, 200);
    return () => clearTimeout(t);
  }, [status, q]);
  return (
    <>
      <h1>Orders</h1>
      <div className="chips" style={{ marginBottom: 12 }}>
        <button className={`chip ${!status ? 'active' : ''}`} onClick={() => navigate('/admin/orders', { replace: true })}>All</button>
        {Object.keys(STATUS_LABEL).map((s) => (
          <button key={s} className={`chip ${status === s ? 'active' : ''}`} onClick={() => navigate(`/admin/orders?status=${s}`, { replace: true })}>{STATUS_LABEL[s]}</button>
        ))}
      </div>
      <div className="search" style={{ maxWidth: 420 }}>
        <Icon name="search" size={18} />
        <input className="input" placeholder="Order no., name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!orders ? <Spinner /> : <OrdersTable orders={orders} onOpen={(o) => navigate(`/admin/orders/${o.order_no}`)} />}
    </>
  );
}

function OrderAdmin({ no }) {
  const { notify } = useStore();
  const [o, setO] = useState(null);
  const [f, setF] = useState(null);
  const [proof, setProof] = useState(null);
  const [proofNote, setProofNote] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = (order) => {
    setO(order);
    setF({ status: order.status, tracking: order.tracking || '', note: '' });
  };
  useEffect(() => {
    api(`/api/admin/orders/${no}`).then(load).catch((e) => setError(e.message));
  }, [no]);
  if (!o || !f) return error ? <ErrorBox error={error} /> : <Spinner />;

  async function save(body) {
    setBusy(true);
    setError('');
    try {
      load(await api(`/api/admin/orders/${o.order_no}`, { method: 'PUT', body }));
      notify('Order updated');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendProof() {
    if (!proof) return setError('Choose the proof file first');
    setError('');
    setProgress(0);
    try {
      const up = await uploadFile(proof, 'proof', setProgress);
      await save({ proof: { file_id: up.id, note: proofNote } });
      setProof(null);
      setProofNote('');
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress(null);
    }
  }

  const a = o.address;
  // money that should be in before this status (e.g. advance before printing, balance before dispatch)
  const unpaidBefore = (status) => (o.payment_plan || []).filter((s) => stageLeft(s) > 0 && stageIsDue(s, status) && s.due !== 'delivery').reduce((t, s) => t + stageLeft(s), 0);
  const payWarning = f.status !== o.status && ['approved', 'printing', 'ready', 'dispatched'].includes(f.status) ? unpaidBefore(f.status) : 0;
  const dl = (id, name) => downloadFile(id, name).catch((e) => setError(e.message));

  return (
    <>
      <Link to="/admin/orders" className="small">← Orders</Link>
      <div className="row" style={{ margin: '10px 0 4px' }}>
        <h1 style={{ margin: 0 }}>Order {o.order_no}</h1>
        <StatusBadge status={o.status} /> <PaymentBadge status={o.payment_status} />
        <div className="spacer" />
        <Link to={`/account/orders/${o.order_no}/invoice`} className="btn btn-outline btn-sm"><Icon name="receipt" size={16} /> Invoice</Link>
      </div>
      <div className="muted small" style={{ marginBottom: 18 }}>Placed {fmtDate(o.created_at)} by {o.customer?.name} · {o.customer?.email} · {o.customer?.phone}</div>
      <ErrorBox error={error} />

      <div className="grid admin-cols">
        <div className="stack">
          <div className="card">
            {o.items.map((l, i) => (
              <div key={i} className="cart-line" style={{ gridTemplateColumns: '96px 1fr auto' }}>
                <Thumb src={l.design?.template_image || l.image} name={l.product_name} />
                <div>
                  <b>{l.product_name}</b> × {l.qty.toLocaleString('en-IN')}
                  <div className="meta">{l.selections.map((s) => `${s.label}: ${s.choice}`).join(' · ')}</div>
                  {l.design.mode === 'template' ? (
                    <div className="info-box small" style={{ marginTop: 8 }}>
                      <b>Template:</b> {l.design.template_name}
                      <div style={{ whiteSpace: 'pre-line', marginTop: 4 }}>{l.design.details}</div>
                      {l.design.logo && <button className="link-btn" onClick={() => dl(l.design.logo.id, l.design.logo.name)}>Download logo ({l.design.logo.name})</button>}
                    </div>
                  ) : (
                    <div className="info-box small" style={{ marginTop: 8 }}>
                      <b>Customer design:</b>{' '}
                      {l.design.file ? <button className="link-btn" onClick={() => dl(l.design.file.id, l.design.file.name)}>{l.design.file.name} ({fmtSize(l.design.file.size)})</button> : 'missing'}
                      {l.design.instructions && <div style={{ marginTop: 4 }}><b>Instructions:</b> {l.design.instructions}</div>}
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <b>{inr(l.line_total)}</b>
                  <div className="tiny muted">{inr(l.per_piece)} / pc</div>
                  <div className="tiny muted">{(l.weight_g / 1000).toFixed(1)} kg</div>
                </div>
              </div>
            ))}
          </div>

          <div className="card card-pad">
            <h3>Send proof to customer</h3>
            <p className="small muted" style={{ marginTop: 0 }}>The customer sees it in their account and can approve or request changes.</p>
            <div className="row">
              <label className="btn btn-outline btn-sm">
                <Icon name="upload" size={16} /> {proof ? proof.name : 'Choose proof file (PDF/JPG/PNG)'}
                <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setProof(e.target.files[0] || null)} />
              </label>
            </div>
            <textarea className="input" style={{ minHeight: 60, marginTop: 10 }} placeholder="Note for the customer (optional)" value={proofNote} onChange={(e) => setProofNote(e.target.value)} />
            {progress !== null && <div className="progress"><div style={{ width: `${progress}%` }} /></div>}
            <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} disabled={busy || progress !== null} onClick={sendProof}>Send proof</button>
            {o.proofs?.length > 0 && (
              <div style={{ marginTop: 14 }}>
                {o.proofs.map((p, i) => (
                  <div key={p.file_id} className="small row" style={{ padding: '3px 0' }}>
                    <Icon name="file" size={14} /> v{i + 1} · {fmtDate(p.at)} <button className="link-btn" onClick={() => dl(p.file_id, p.name)}>{p.name}</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card card-pad">
            <h3>History</h3>
            <ul className="timeline">
              {[...o.history].reverse().map((h, i) => (
                <li key={i}><b>{h.event}</b><div className="tiny muted">{fmtDate(h.at)} · {h.by}</div></li>
              ))}
            </ul>
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad stack">
            <h3>Update order</h3>
            {payWarning > 0 && <div className="warn-box small">{inr(payWarning)} due before "{STATUS_LABEL[f.status]}" is not received yet.</div>}
            <Field label="Order status">
              <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Courier & tracking"><input className="input" value={f.tracking} onChange={(e) => setF({ ...f, tracking: e.target.value })} placeholder="e.g. DTDC — D123456789" /></Field>
            <Field label="Internal note (saved to history)"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <button className="btn btn-primary" disabled={busy} onClick={() => save(f)}>Save changes</button>
          </div>

          <AdminPayments order={o} onChange={load} />

          <div className="card card-pad small">
            <h3>Totals</h3>
            <div className="kv"><span>Items</span><span>{inr(o.subtotal)}</span></div>
            <div className="kv"><span>Design handling</span><span>{inr(o.design_charges)}</span></div>
            <div className="kv"><span>Shipping ({o.shipping_zone})</span><span>{inr(o.shipping)}</span></div>
            <div className="kv"><span>GST</span><span>{inr(o.gst)}</span></div>
            <div className="kv total"><span>Total</span><span>{inr(o.total)}</span></div>
          </div>

          <div className="card card-pad small">
            <h3>Ship to</h3>
            <b>{a.name}</b>{a.company ? ` · ${a.company}` : ''}<br />
            {a.line1}{a.line2 ? `, ${a.line2}` : ''}<br />{a.city}, {a.state} – {a.pincode}<br />
            <a href={`tel:${a.phone}`}>{a.phone}</a>{a.gstin ? <><br />GSTIN: {a.gstin}</> : null}
            {o.notes && <div className="info-box" style={{ marginTop: 10 }}><b>Customer note:</b> {o.notes}</div>}
          </div>
        </div>
      </div>
    </>
  );
}

function ProductsAdmin() {
  const { navigate } = useRouter();
  const [items, setItems] = useState(null);
  useEffect(() => {
    api('/api/admin/products').then(setItems);
  }, []);
  if (!items) return <Spinner />;
  return (
    <>
      <div className="row">
        <h1 style={{ margin: 0 }}>Products</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => navigate('/admin/products/new')}><Icon name="plus" size={18} /> Add product</button>
      </div>
      <p className="muted small">Click a product to edit its photos, quantity slabs (rate card), options like pocket / spine / clip, and visibility.</p>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th style={{ width: 80 }}></th><th>Product</th><th>Category</th><th>From</th><th>Slabs</th><th>Photos</th><th>Status</th></tr></thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id} className="click" onClick={() => navigate(`/admin/products/${p.id}`)}>
                <td><Thumb src={p.images?.[0]} name={p.name} category={p.category} style={{ width: 64, height: 48, borderRadius: 8 }} /></td>
                <td><b>{p.name}</b>{p.featured ? <span className="status s-printing" style={{ marginLeft: 8 }}>Featured</span> : null}<div className="tiny muted">/{p.slug}</div></td>
                <td>{p.category}</td>
                <td>{inr(startingPrice(p))}</td>
                <td className="small">{p.slabs.length}</td>
                <td className="small">{p.images.length || <span style={{ color: 'var(--amber)' }}>none</span>}</td>
                <td>{p.active ? <span className="status s-delivered">Live</span> : <span className="status s-cancelled">Hidden</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CustomersAdmin() {
  const { config } = useStore();
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [reset, setReset] = useState(null); // { name, phone, password }
  useEffect(() => {
    api('/api/admin/customers').then(setItems);
  }, []);
  if (!items) return <Spinner />;

  // Customers who forgot their password: make a new one and send it to them on WhatsApp
  async function resetPassword(u) {
    if (!window.confirm(`Make a new password for ${u.name}? Their old password will stop working.`)) return;
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    const pw = Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => abc[n % abc.length]).join('');
    await api(`/api/admin/team/${u.id}`, { method: 'PUT', body: { new_password: pw } });
    setReset({ name: u.name, phone: u.phone, password: pw });
  }
  const t = q.trim().toLowerCase();
  const list = t ? items.filter((u) => [u.name, u.email, u.phone].some((v) => String(v || '').toLowerCase().includes(t))) : items;
  const site = window.location.origin;

  return (
    <>
      <div className="row" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Customers <span className="muted small">({items.length})</span></h1>
        <div className="spacer" />
        <input className="input" style={{ maxWidth: 260 }} placeholder="Search name, mobile, email…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {reset && (
        <div className="ok-box stack" style={{ marginBottom: 14 }}>
          <div>New password for <b>{reset.name}</b>: <code className="code-inline" style={{ fontSize: '1rem' }}>{reset.password}</code></div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <a className="btn btn-wa btn-sm" target="_blank" rel="noreferrer"
              href={waLink(reset.phone, `Hi ${reset.name}, your new YES Print password is: ${reset.password}\nLog in at ${site}/login with your mobile number. You can change the password in My Account.`)}>
              <Icon name="chat" size={15} /> Send on WhatsApp
            </a>
            <button className="btn btn-outline btn-sm" onClick={() => setReset(null)}>Done</button>
          </div>
          <span className="tiny muted">This password is shown only now.</span>
        </div>
      )}
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Mobile</th><th>Email</th><th>Joined</th><th>Orders</th><th>Total spent</th><th /></tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td><b>{u.name}</b>{u.role === 'admin' && <span className="status s-printing" style={{ marginLeft: 6 }}>admin</span>}</td>
                <td>{u.phone ? <a href={`tel:${u.phone}`}>{u.phone}</a> : '—'}</td>
                <td className="small">{u.email || <span className="muted">—</span>}</td>
                <td className="small">{fmtDate(u.created_at)}</td>
                <td>{u.orders}</td>
                <td>{inr(u.spent)}</td>
                <td>{u.role === 'customer' && <button className="btn btn-outline btn-sm" onClick={() => resetPassword(u)}>Reset password</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

