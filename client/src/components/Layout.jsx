import { useState } from 'react';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { Icon } from './ui.jsx';
import { waLink } from '../lib/format.js';
import { assetUrl, APP_MODE, isInstalledApp } from '../lib/api.js';
import { isAndroid } from '../pages/GetApp.jsx';
import { HeaderSearch } from './Search.jsx';

export function Logo({ dark = false }) {
  const { config } = useStore();
  const b = config?.business || {};
  return (
    <Link to="/" className="logo" style={dark ? { color: '#fff' } : undefined}>
      <span className="logo-mark">
        {b.logo_url ? <img src={assetUrl(b.logo_url)} alt="" /> : <span>yes<br />print</span>}
      </span>
      <span>
        <div className="logo-name">{b.name || 'YES Print House'}™</div>
        <div className="logo-tag">{(b.tagline || 'Always Yes').toUpperCase()}</div>
      </span>
    </Link>
  );
}

/** Slim "Get the app" strip for visitors on Android phones (hidden for 14 days after closing). */
function AppStrip() {
  const KEY = 'yp_app_strip_closed';
  const [show, setShow] = useState(() => {
    try {
      return Date.now() - Number(localStorage.getItem(KEY) || 0) > 14 * 864e5;
    } catch {
      return true;
    }
  });
  if (!show) return null;
  const close = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setShow(false);
  };
  return (
    <div className="app-strip">
      <img src="/icons/icon-192.png" alt="" />
      <span><b>Get the YES Print app</b><small>Faster ordering &amp; order tracking</small></span>
      <Link to="/app" className="btn btn-sm app-strip-btn">Install</Link>
      <button onClick={close} aria-label="Close"><Icon name="x" size={16} /></button>
    </div>
  );
}

export function Header() {
  const { cart, user, config } = useStore();
  const { navigate, path } = useRouter();
  const [open, setOpen] = useState(false);
  const [bar, setBar] = useState(true);
  const count = cart.length;
  const inApp = isInstalledApp() || APP_MODE !== 'web';
  return (
    <>
      {config?.app?.available && !inApp && isAndroid() && path !== '/app' && <AppStrip />}
      {bar && (
        <div className="topbar">
          PAN India delivery on premium printing — Always Yes.{' '}
          <a href={waLink(config?.business?.whatsapp)} target="_blank" rel="noreferrer">Talk to us on WhatsApp today.</a>
          <button onClick={() => setBar(false)} aria-label="Close" style={{ position: 'absolute', right: 12, top: 6, background: 'none', border: 0, color: '#fff', cursor: 'pointer' }}>
            <Icon name="x" size={16} />
          </button>
        </div>
      )}
      <header className="header">
        <div className="container" style={{ position: 'relative' }}>
          <Logo />
          <HeaderSearch className="hs-desk" />
          <nav className={`nav ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
            <Link to="/products" activeClass="active">Products</Link>
            <Link to="/templates" activeClass="active">Templates</Link>
            <Link to="/shop?first=profession">Professions</Link>
            <Link to="/about" activeClass="active">About &amp; Contact</Link>
            {config?.app?.available && !inApp && <Link to="/app" activeClass="active" className="nav-app"><Icon name="download" size={15} /> Get the app</Link>}
            {user?.role === 'admin' && <Link to="/admin" activeClass="active">Admin</Link>}
            {user?.role === 'designer' && <Link to="/admin/templates" activeClass="active">Templates portal</Link>}
          </nav>
          <div className="header-actions">
            <Link to={user ? '/account' : '/login'} className="icon-btn" aria-label="Account">
              <Icon name="user" size={18} />
            </Link>
            <Link to="/cart" className="icon-btn" aria-label="Cart">
              <Icon name="cart" size={18} />
              {count > 0 && <span className="badge-count">{count}</span>}
            </Link>
            <Link to="/products" className="btn btn-primary hide-sm">Order Now</Link>
            <button className="icon-btn menu-toggle" onClick={() => setOpen((o) => !o)} aria-label="Menu">
              <Icon name={open ? 'x' : 'menu'} size={18} />
            </button>
          </div>
        </div>
        <div className="container hs-mob-row"><HeaderSearch className="hs-mob" /></div>
      </header>
    </>
  );
}

export function Footer() {
  const { config } = useStore();
  const b = config?.business || {};
  const cats = ['Doctor File Covers', 'CA File Covers', 'Office File Covers', 'Pamphlets', 'Brochures', 'Letterheads', 'Stickers & Labels'];
  const slug = (s) => s.toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, '-');
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div>
          <Logo dark />
          <p style={{ marginTop: 18 }}>A Venture of {b.legal_name || 'YCE Industries Pvt. Ltd.'}<br />Printing | Packaging | Branding</p>
          <p className="small" style={{ color: 'var(--brand-300)', fontWeight: 600 }}>India's Largest File Cover Manufacturer<br />Trade Mark Registered</p>
        </div>
        <div>
          <h4>Products</h4>
          {cats.map((c) => (
            <Link key={c} to={`/products/${slug(c).replace('stickers-labels', 'stickers-labels')}`}>{c}</Link>
          ))}
        </div>
        <div>
          <h4>Company</h4>
          <Link to="/about">About &amp; Contact</Link>
          <Link to="/templates">Templates</Link>
          <Link to="/account">My Orders</Link>
          <Link to="/policies/shipping">Shipping Policy</Link>
          <Link to="/policies/refund">Refund &amp; Reprint Policy</Link>
          {config?.app?.available && <Link to="/app">Download Android app</Link>}
        </div>
        <div>
          <h4>Get in touch</h4>
          {(b.phones || []).map((p) => (
            <a key={p} href={`tel:${p.replace(/\s/g, '')}`} className="contact-line"><Icon name="phone" size={16} /> {p}</a>
          ))}
          <a href={waLink(b.whatsapp)} target="_blank" rel="noreferrer" className="contact-line"><Icon name="chat" size={16} style={{ color: 'var(--green)' }} /> Chat on WhatsApp</a>
          {b.email && <a href={`mailto:${b.email}`} className="contact-line"><Icon name="mail" size={16} /> {b.email}</a>}
          <div className="contact-line"><Icon name="pin" size={16} /> PAN India Delivery · {b.address}</div>
          <div className="contact-line"><Icon name="clock" size={16} /> {b.hours}</div>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} {b.name || 'YES Print House'}™. Powered by YCE Network — Printing • Branding • Digital Marketing.</span>
        <span>
          <Link to="/policies/privacy">Privacy Policy</Link> · <Link to="/policies/terms">Terms</Link>
        </span>
      </div>
    </footer>
  );
}

export function WhatsAppFloat() {
  const { config } = useStore();
  return (
    <a className="wa-float" href={waLink(config?.business?.whatsapp)} target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp">
      <Icon name="chat" size={26} />
    </a>
  );
}

export function PageHero({ title, text, crumbs }) {
  return (
    <section className="page-hero">
      <div className="container">
        {crumbs && (
          <div className="crumbs">
            <Link to="/">Home</Link> › {crumbs}
          </div>
        )}
        <h1>{title}</h1>
        {text && <p>{text}</p>}
      </div>
    </section>
  );
}
