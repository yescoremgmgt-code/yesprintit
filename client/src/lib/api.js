// API client. The login token lives in localStorage.
const TOKEN_KEY = 'yp_token';
const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};

// Website: '' (same server). Android apps: the live server address, e.g. https://www.yesprintit.com
export const API_BASE = String(ENV.VITE_API_URL || '').replace(/\/+$/, '');
// 'web' (website), 'customer' (customer Android app) or 'admin' (admin Android app)
export const isNativeApp = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

// In "live" mode the Android apps load these pages straight from the store server and say which app they are
// with ?app=customer or ?app=admin on the first page. Remember that for the rest of the session.
// Installed app: Capacitor (Android Studio build), PWABuilder/Trusted Web Activity, or "Add to Home screen"
export const isInstalledApp = () => {
  if (isNativeApp()) return true;
  try {
    // Only the app's own window counts. (Not document.referrer: links opened from WhatsApp, Gmail etc.
    // also arrive with an android-app:// referrer, and those visitors are in normal Chrome.)
    return window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
};

function detectMode() {
  if (ENV.VITE_APP_MODE) return ENV.VITE_APP_MODE; // packed app (mode built in)
  try {
    // The apps open the site with ?app=customer or ?app=admin (PWABuilder start URL / Capacitor live mode).
    // Remember it: for good inside the Capacitor app, for this visit in a browser or PWABuilder app.
    const store = isNativeApp() ? localStorage : sessionStorage;
    const fromUrl = new URLSearchParams(window.location.search).get('app');
    if (fromUrl === 'admin' || fromUrl === 'customer') store.setItem('yp_app_mode', fromUrl);
    const saved = store.getItem('yp_app_mode');
    if (saved === 'admin' || saved === 'customer') return saved;
    if (isInstalledApp()) return 'customer';
  } catch {
    /* storage unavailable */
  }
  return 'web';
}
export const APP_MODE = detectMode();

/** Turn a server path like /uploads/abc.jpg into a full URL inside the apps. */
export const assetUrl = (src) => (src && src.startsWith('/') && !src.startsWith('//') ? API_BASE + src : src);

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
export function setToken(t) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(API_BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Upload a file with progress. kind = design | image | proof */
export function uploadFile(file, kind, onProgress) {
  return uploadTo(`/api/uploads?kind=${kind}`, file, onProgress);
}

/** Send one file as the request body to an API path (used for designs, photos and the Android app). */
export function uploadTo(apiPath, file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${apiPath}`);
    const t = getToken();
    if (t) xhr.setRequestHeader('Authorization', `Bearer ${t}`);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data?.error || 'Upload failed'));
    };
    xhr.onerror = () => reject(new Error('Upload failed — check your connection'));
    xhr.send(file);
  });
}

/** Download a private file (design / proof) with the login token. */
export async function downloadFile(id, name) {
  if (isNativeApp()) {
    // Android WebView can't save blobs: get a 10-minute signed link and open it in the phone's browser / PDF viewer.
    const { url } = await api(`/api/files/${id}/link`, { method: 'POST' });
    window.open(API_BASE + url, '_system');
    return;
  }
  const res = await fetch(`${API_BASE}/api/files/${id}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error('Could not open file');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'file';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
