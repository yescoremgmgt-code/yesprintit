import { lazy, Suspense, useEffect } from 'react';
import GetApp from './pages/GetApp.jsx';
import { useRouter, matchPath } from './lib/router.jsx';
import { APP_MODE } from './lib/api.js';
import { setupBackButton } from './lib/native.js';
import { Logo } from './components/Layout.jsx';
import { Header, Footer, WhatsAppFloat } from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import Home from './pages/Home.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import { Products, Templates } from './pages/Products.jsx';
import { Cart, Checkout } from './pages/Cart.jsx';
import { Login, Account, OrderDetail, Invoice } from './pages/Account.jsx';
import { About, Policy } from './pages/Info.jsx';
import Shop from './pages/Shop.jsx';

const Admin = lazy(() => import('./admin/Admin.jsx'));

const ROUTES = [
  ['/', () => <Home />],
  ['/products', () => <Products />],
  ['/products/:slug', (p) => <ProductDetail slug={p.slug} />],
  ['/templates', () => <Templates />],
  ['/shop', () => <Shop />],
  ['/cart', () => <Cart />],
  ['/checkout', () => <Checkout />],
  ['/login', () => <Login />],
  ['/register', () => <Login register />],
  ['/account', () => <Account />],
  ['/account/orders/:no', (p) => <OrderDetail no={p.no} />],
  ['/about', () => <About />],
  ['/app', () => <GetApp />],
  ['/policies/:kind', (p) => <Policy kind={p.kind} />],
];

export default function App() {
  const { path, navigate } = useRouter();
  const adminApp = APP_MODE === 'admin';
  const adminAllowed = path.startsWith('/admin') || path === '/login' || /^\/account\/orders\/[^/]+\/invoice$/.test(path);

  // Android back button: go back a page instead of closing the app
  useEffect(() => {
    let cleanup = () => {};
    setupBackButton(navigate).then((c) => (cleanup = c));
    return () => cleanup();
  }, []);

  // The admin Android app only shows the admin panel (plus login and invoices).
  useEffect(() => {
    if (adminApp && !adminAllowed) navigate('/admin', { replace: true });
  }, [adminApp, adminAllowed]);

  useEffect(() => {
    if (!path.startsWith('/products/')) document.title = 'YES Print | Printing Solutions Across India | Always Yes';
  }, [path]);

  if (path.startsWith('/admin')) {
    return <ErrorBoundary resetKey={path}><Suspense fallback={<Spinner />}><Admin /></Suspense></ErrorBoundary>;
  }
  if (adminApp) {
    if (!adminAllowed) return <Spinner />;
    if (path === '/login') {
      return (
        <>
          <header className="header"><div className="container"><Logo /><span className="tiny" style={{ color: 'var(--brand-300)', marginLeft: 'auto' }}>Admin app</span></div></header>
          <Login />
        </>
      );
    }
  }
  const inv = matchPath('/account/orders/:no/invoice', path);
  if (inv) return <Invoice no={inv.no} />;

  let page = null;
  for (const [pattern, render] of ROUTES) {
    const params = matchPath(pattern, path);
    if (params) {
      page = render(params);
      break;
    }
  }
  return (
    <>
      <Header />
      <main style={{ minHeight: '60vh' }}>
        <ErrorBoundary resetKey={path}>
          {page || (
            <div className="container empty" style={{ padding: '100px 20px' }}>
              <h1>Page not found</h1>
              <a href="/">Go to home page</a>
            </div>
          )}
        </ErrorBoundary>
      </main>
      <Footer />
      <WhatsAppFloat />
    </>
  );
}
