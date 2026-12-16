// App-wide state: site config, logged-in user, cart, toasts.
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from './api.js';

const Ctx = createContext(null);
const CART_KEY = 'yp_cart';

function loadCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
  } catch {
    return [];
  }
}

export function StoreProvider({ children }) {
  const [config, setConfig] = useState(null);
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!getToken());
  const [cart, setCart] = useState(loadCart);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    api('/api/config').then(setConfig).catch(() => setConfig({ business: {}, payment: {}, tax: {}, design: {}, categories: [], industries: [], gateway: {} }));
    if (getToken()) {
      api('/api/auth/me')
        .then(setUser)
        .catch(() => setToken(null))
        .finally(() => setAuthReady(true));
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      /* storage unavailable */
    }
  }, [cart]);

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
  };

  const addToCart = (item) => setCart((c) => [...c, { ...item, key: Date.now() + '-' + Math.random().toString(36).slice(2, 7) }]);
  const updateCartItem = (key, patch) => setCart((c) => c.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const removeFromCart = (key) => setCart((c) => c.filter((i) => i.key !== key));
  const clearCart = () => setCart([]);

  return (
    <Ctx.Provider value={{ config, reloadConfig: () => api('/api/config').then(setConfig).catch(() => {}), user, setUser, authReady, login, logout, cart, addToCart, updateCartItem, removeFromCart, clearCart, notify }}>
      {children}
      {toast && <div className="toast">{toast}</div>}
    </Ctx.Provider>
  );
}

export const useStore = () => useContext(Ctx);

/** Convert cart items into the shape the API expects. */
export const cartPayload = (cart) =>
  cart.map((i) => ({ product_id: i.product_id, qty: i.qty, options: i.options, design: i.design }));
