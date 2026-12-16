// Android back button inside the apps.
// Order: close an open pop-up → close the menu → go back a page → (on the home screen) exit the app.
import { APP_MODE, isNativeApp } from './api.js';

export async function setupBackButton(navigate) {
  if (!isNativeApp()) return () => {};
  let App;
  try {
    ({ App } = await import('@capacitor/app'));
  } catch {
    return () => {}; // plugin not installed — Android keeps its default behaviour
  }
  const home = APP_MODE === 'admin' ? '/admin' : '/';
  const handle = await App.addListener('backButton', () => {
    const closeModal = document.querySelector('.modal .close');
    if (closeModal) return closeModal.click();
    const openMenu = document.querySelector('.nav.open');
    if (openMenu) return document.querySelector('.menu-toggle')?.click();
    const here = window.location.pathname;
    if (here === home || (APP_MODE === 'admin' && here === '/login')) return App.exitApp();
    if (window.history.length > 1) window.history.back();
    else navigate(home, { replace: true });
  });
  return () => handle.remove();
}
