// Top-right account button: shows the customer's name; opens a menu with running orders,
// order history, payments, cart and profile.
import { useEffect, useRef, useState } from 'react';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Icon } from './ui.jsx';
import { inr, firstName } from '../lib/format.js';

export const isRunning = (o) => !['delivered', 'cancelled'].includes(o.status);

export function AccountMenu() {
  const { user, cart, logout, requireAccount } = useStore();
  const { navigate, path } = useRouter();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null); // { running, history, due }
  const box = useRef(null);

  // close when tapping outside or changing page
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  // fresh counts each time the menu opens
  useEffect(() => {
    if (!open || !user) return;
    Promise.all([api('/api/orders'), api('/api/me/payments')])
      .then(([orders, pay]) => setInfo({ running: orders.filter(isRunning).length, history: orders.filter((o) => !isRunning(o)).length, due: pay.totals.due_now }))
      .catch(() => {});
  }, [open, user?.id]);

  if (!user) {
    return (
      <Link to="/login" className="acct-btn guest" aria-label="Log in">
        <Icon name="user" size={18} />
        <span className="acct-name">Log in</span>
      </Link>
    );
  }
  const first = firstName(user.name);
  const go = (to) => {
    setOpen(false);
    navigate(to);
  };
  const Item = ({ to, icon, label, badge, warn }) => (
    <button type="button" className="acct-item" onClick={() => go(to)}>
      <span className="acct-ic"><Icon name={icon} size={17} /></span>
      <span className="acct-label">{label}</span>
      {badge ? <span className={`acct-badge ${warn ? 'warn' : ''}`}>{badge}</span> : null}
    </button>
  );

  return (
    <div className="acct" ref={box}>
      <button type="button" className={`acct-btn ${open ? 'on' : ''}`} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <span className="acct-avatar">{first[0]?.toUpperCase()}</span>
        <span className="acct-name">{first}</span>
        <Icon name="down" size={14} className="acct-caret" />
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <div className="acct-head">
            <span className="acct-avatar lg">{first[0]?.toUpperCase()}</span>
            <div>
              <b>{user.name}</b>
              <small>{user.phone || user.email}</small>
            </div>
          </div>
          <Item to="/account?tab=running" icon="truck" label="Running orders" badge={info?.running || null} />
          <Item to="/account?tab=history" icon="receipt" label="Order history" badge={info?.history || null} />
          <Item to="/account?tab=payments" icon="card" label="Payments" badge={info?.due > 0 ? `${inr(info.due)} due` : null} warn />
          <Item to="/cart" icon="cart" label="My cart" badge={cart.length || null} />
          <Item to="/account?tab=profile" icon="user" label="Profile & password" />
          {user.role === 'admin' && <Item to="/admin" icon="layers" label="Admin panel" />}
          {user.role === 'designer' && <Item to="/admin/templates" icon="layers" label="Templates portal" />}
          <button type="button" className="acct-item out" onClick={() => { setOpen(false); logout(); navigate('/'); }}>
            <span className="acct-ic"><Icon name="logout" size={17} /></span>
            <span className="acct-label">Log out</span>
          </button>
        </div>
      )}
    </div>
  );
}
