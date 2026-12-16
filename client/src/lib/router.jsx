// Tiny client-side router (no extra dependency).
import { createContext, useContext, useEffect, useState, useCallback } from 'react';

const RouterCtx = createContext(null);

export function RouterProvider({ children }) {
  const [loc, setLoc] = useState(() => ({ path: window.location.pathname, search: window.location.search }));
  useEffect(() => {
    const on = () => setLoc({ path: window.location.pathname, search: window.location.search });
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const navigate = useCallback((to, { replace = false } = {}) => {
    if (to === window.location.pathname + window.location.search) return;
    window.history[replace ? 'replaceState' : 'pushState']({}, '', to);
    const u = new URL(to, window.location.origin);
    setLoc({ path: u.pathname, search: u.search });
    if (!u.hash) window.scrollTo(0, 0);
  }, []);
  return <RouterCtx.Provider value={{ ...loc, query: new URLSearchParams(loc.search), navigate }}>{children}</RouterCtx.Provider>;
}

export const useRouter = () => useContext(RouterCtx);

export function Link({ to, children, className, activeClass, onClick, ...rest }) {
  const { navigate, path } = useRouter();
  const active = activeClass && (to === '/' ? path === '/' : path.startsWith(to));
  return (
    <a
      href={to}
      className={[className, active ? activeClass : ''].filter(Boolean).join(' ') || undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || rest.target) return;
        e.preventDefault();
        onClick?.(e);
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/** Match "/products/:slug" against a path. Returns params or null. */
export function matchPath(pattern, path) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
  const m = re.exec(path);
  if (!m) return null;
  const params = {};
  keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
  return params;
}
