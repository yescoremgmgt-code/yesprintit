// App-wide state: site config, logged-in user, cart, recently viewed, searches, toasts.
// Cart, recently viewed and searches are saved on the customer's account, so they are the same
// on every phone / computer they log in from (and survive reinstalling the app).
import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { api, getToken, setToken } from './api.js';
import { useRouter } from './router.jsx';
import { Modal, Icon } from '../components/ui.jsx';

const Ctx = createContext(null);
const KEYS = { cart: 'yp_cart', recent: 'yp_recent', searches: 'yp_searches' };
const PENDING_KEY = 'yp_pending_add';

function load(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function save(key, v) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}
const uniq = (a) => [...new Set(a.filter(Boolean))];

// Why we are asking a visitor to make an account
const WHY = {
  cart: 'to add items to your cart',
  search: 'to search',
  upload: 'to upload your design',
  order: 'to place an order',
  default: 'to continue',
};

/** Remember an item the visitor tried to add before logging in; it is added right after login. */
export function setPendingAdd(item, goCheckout) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ item, goCheckout: !!goCheckout }));
  } catch {
    /* ignore */
  }
}
export function takePendingAdd() {
  try {
    const v = JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null');
    sessionStorage.removeItem(PENDING_KEY);
    return v;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }) {
  const { navigate, path } = useRouter();
  const [config, setConfig] = useState(null);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!getToken());
  const [cart, setCart] = useState(() => load(KEYS.cart));
  const [recent, setRecent] = useState(() => load(KEYS.recent));
  const [searches, setSearches] = useState(() => load(KEYS.searches));
  const [toast, setToast] = useState(null);
  const [gate, setGate] = useState(null);
  const synced = useRef(false); // true once the account's saved data has been merged in

  useEffect(() => {
    api('/api/config').then(setConfig).catch(() => setConfig({ business: {}, payment: {}, tax: {}, design: {}, categories: [], industries: [], gateway: {} }));
    if (getToken()) {
      api('/api/auth/me')
        .then(setUser)
        .catch(() => setToken(null))
        .finally(() => setAuthReady(true));
    }
  }, []);

  // keep a copy on this device (fast start, works offline for a moment)
  useEffect(() => save(KEYS.cart, cart), [cart]);
  useEffect(() => save(KEYS.recent, recent), [recent]);
  useEffect(() => save(KEYS.searches, searches), [searches]);

  // logged in: merge what is on this device with what is saved on the account
  useEffect(() => {
    synced.current = false;
    if (!user) return;
    let gone = false;
    api('/api/me/data')
      .then((d) => {
        if (gone) return;
        const keys = new Set(d.cart.map((i) => i.key));
        setCart((local) => [...d.cart, ...local.filter((i) => !keys.has(i.key))]);
        setRecent((local) => uniq([...local, ...d.recent]).slice(0, 12));
        setSearches((local) => uniq([...local, ...d.searches]).slice(0, 15));
        synced.current = true;
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [user?.id]);

  // save changes to the account (a moment after the last change)
  useEffect(() => {
    if (!user || !synced.current) return;
    const t = setTimeout(() => api('/api/me/data', { method: 'PUT', body: { cart, recent, searches } }).catch(() => {}), 700);
    return () => clearTimeout(t);
  }, [cart, recent, searches, user?.id, synced.current]);

  const notify = useCallback((msg) => {
    setToast(msg);
    clearTimeout(window.__ypToast);
    window.__ypToast = setTimeout(() => setToast(null), 3200);
  }, []);

  const login = (token, u) => {
    setToken(token);
    setUser(u);
  };
  const logout = () => {
    setToken(null);
    setUser(null);
    // the next person using this phone/computer must not see this customer's things
    setCart([]);
    setRecent([]);
    setSearches([]);
  };

  /** Returns true if logged in; otherwise shows the "create a free account" box. */
  const requireAccount = (why = 'default') => {
    if (user) return true;
    setGate(why);
    return false;
  };

  const addToCart = (item) => setCart((c) => [...c, { ...item, key: Date.now() + '-' + Math.random().toString(36).slice(2, 7) }]);
  const updateCartItem = (key, patch) => setCart((c) => c.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const removeFromCart = (key) => setCart((c) => c.filter((i) => i.key !== key));
  const clearCart = () => setCart([]);
  const addRecent = (slug) => slug && setRecent((r) => uniq([slug, ...r]).slice(0, 12));
  const addSearch = (q) => {
    const t = String(q || '').trim().slice(0, 80);
    if (t.length >= 2) setSearches((s) => uniq([t, ...s.filter((x) => x.toLowerCase() !== t.toLowerCase())]).slice(0, 15));
  };
  const clearSearches = () => setSearches([]);

  const next = encodeURIComponent(path + window.location.search);
  const goAuth = (where) => {
    setGate(null);
    navigate(`/${where}?next=${next}`);
  };

  return (
    <Ctx.Provider
      value={{
        config, reloadConfig: () => api('/api/config').then(setConfig).catch(() => {}),
        user, setUser, authReady, login, logout, requireAccount,
        cart, addToCart, updateCartItem, removeFromCart, clearCart,
        recent, addRecent, searches, addSearch, clearSearches,
        notify,
      }}
    >
      {children}
      {gate && (
        <Modal onClose={() => setGate(null)}>
          <div className="gate">
            <span className="gate-icon"><Icon name="user" size={28} /></span>
            <h2>Create a free account {WHY[gate] || WHY.default}</h2>
            <p className="muted">It takes 30 seconds — just your name, mobile number and a password.</p>
            <ul className="gate-list">
              <li><Icon name="check" size={15} stroke={3} /> Your cart, searches and recently viewed items are saved</li>
              <li><Icon name="check" size={15} stroke={3} /> Track orders, approve proofs and pay online</li>
              <li><Icon name="check" size={15} stroke={3} /> Same account on the app and the website</li>
            </ul>
            <button className="btn btn-primary btn-lg btn-block" onClick={() => goAuth('register')}>Create account</button>
            <button className="btn btn-outline btn-block" style={{ marginTop: 8 }} onClick={() => goAuth('login')}>I already have an account — Log in</button>
          </div>
        </Modal>
      )}
      {toast && <div className="toast">{toast}</div>}
    </Ctx.Provider>
  );
}

export const useStore = () => useContext(Ctx);

/** Convert cart items into the shape the API expects. */
export const cartPayload = (cart) =>
  cart.map((i) => ({ product_id: i.product_id, qty: i.qty, options: i.options, design: i.design }));
