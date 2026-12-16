import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from './lib/router.jsx';
import { StoreProvider } from './lib/store.jsx';
import App from './App.jsx';
import './styles.css';
import './styles-depth.css'; // 3D / depth look (remove this line to switch it off)
import './styles-store.css'; // marketplace home page, search, reviews
import { APP_MODE } from './lib/api.js';

// Inside the Android apps: room for the status bar, no promo bar.
if (APP_MODE !== 'web') document.documentElement.classList.add('app');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider>
      <StoreProvider>
        <App />
      </StoreProvider>
    </RouterProvider>
  </StrictMode>,
);

// Service worker: makes the site installable (PWA / PWABuilder) and shows an offline page.
// Not used inside the Android Studio (Capacitor) apps.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  if (!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
}
