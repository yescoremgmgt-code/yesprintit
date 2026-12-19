// YES Print store — API + web server.
// Run:  node server/index.js      (Node.js 22.13 or newer; no npm packages needed)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, getSettings, saveSetting } from './lib/db.js';
import { HttpError, sendJson } from './lib/http.js';
import { currentUser, hashPassword } from './lib/auth.js';
import { createGateway } from './lib/payments.js';
import { buildRoutes } from './routes.js';
import { createBackup } from './lib/backup.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DIST_DIR = path.resolve(process.env.CLIENT_DIST || path.join(ROOT, 'client', 'dist'));
const PORT = Number(process.env.PORT || 8080);
// Origins allowed to call the API from another address — the Android apps run on http(s)://localhost.
const APP_ORIGINS = (process.env.APP_ORIGINS || 'http://localhost,https://localhost,capacitor://localhost')
  .split(',').map((s) => s.trim()).filter(Boolean);

const dirs = {
  publicUploads: path.join(DATA_DIR, 'uploads'),
  privateUploads: path.join(DATA_DIR, 'private'),
  app: path.join(DATA_DIR, 'app'), // the Android app (APK) customers download from the website
};
for (const d of [DATA_DIR, dirs.publicUploads, dirs.privateUploads, dirs.app]) fs.mkdirSync(d, { recursive: true });

// Signing secret for login tokens: APP_SECRET env, or a random one stored in the data folder.
function loadSecret() {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  const f = path.join(DATA_DIR, '.secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(f, 'utf8').trim();
}

const db = openDb(path.join(DATA_DIR, 'store.db'));
const secret = loadSecret();
const gateway = createGateway(() => getSettings(db).gateway);


// First run: create the admin account.
if (!db.prepare("SELECT id FROM users WHERE role = 'admin'").get()) {
  const email = (process.env.ADMIN_EMAIL || 'admin@yesprintit.com').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  db.prepare("INSERT INTO users (name, email, phone, password_hash, role) VALUES ('Admin', ?, '', ?, 'admin')").run(email, hashPassword(password));
  console.log('\n=== Admin account created ===');
  console.log(`  Email:    ${email}`);
  if (!process.env.ADMIN_PASSWORD) console.log(`  Password: ${password}   (save this now — it is not shown again)`);
  console.log('=============================\n');
}

const backup = createBackup({ db, dirs, dataDir: DATA_DIR, defaultFolder: path.resolve(process.env.BACKUP_DIR || path.join(ROOT, 'backups')) });
const router = buildRoutes({ db, secret, dirs, gateway, backup });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.map': 'application/json',
  '.apk': 'application/vnd.android.package-archive',
};

function serveFile(res, file, { cache = 'public, max-age=3600', downloadName } = {}) {
  const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cache };
  if (downloadName) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

/** Serve a file from inside baseDir only (blocks ../ tricks). */
function safeJoin(baseDir, urlPath) {
  const p = path.normalize(path.join(baseDir, decodeURIComponent(urlPath)));
  return p.startsWith(baseDir + path.sep) ? p : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  const origin = req.headers.origin;
  if (origin && APP_ORIGINS.includes(origin) && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-File-Name');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
  }

  try {
    if (url.pathname.startsWith('/api/')) {
      const m = router.match(req.method, url.pathname);
      if (!m) throw new HttpError(404, 'Not found');
      const ctx = { req, res, params: m.params, query: url.searchParams, user: currentUser(req, db, secret) };
      const out = await m.handler(ctx);
      if (out && out.__file) return serveFile(res, out.__file, { cache: 'private, no-store', downloadName: out.name });
      return sendJson(res, 200, out ?? { ok: true });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');

    if (url.pathname.startsWith('/uploads/')) {
      const f = safeJoin(dirs.publicUploads, url.pathname.slice('/uploads/'.length));
      if (f && fs.existsSync(f) && fs.statSync(f).isFile()) return serveFile(res, f, { cache: 'public, max-age=604800' });
      throw new HttpError(404, 'Not found');
    }

    // Android app verification for PWABuilder / Trusted Web Activity (set in Admin → Settings)
    // The Android app customers download from the "Get the app" page (uploaded in Admin -> Settings)
    if (url.pathname === '/download/yesprint.apk' && (req.method === 'GET' || req.method === 'HEAD')) {
      const f = path.join(dirs.app, 'yesprint.apk');
      const meta = getSettings(db).app_download || {};
      if (!meta.enabled || !fs.existsSync(f)) throw new HttpError(404, 'The app is not available right now');
      if (req.method === 'GET') saveSetting(db, 'app_download', { ...meta, downloads: (meta.downloads || 0) + 1 });
      const name = `YES-Print-${(meta.version || 'app').replace(/[^A-Za-z0-9._-]/g, '')}.apk`;
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Length': fs.statSync(f).size,
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(f).pipe(res);
    }
    if (url.pathname === '/.well-known/assetlinks.json') {
      const v = getSettings(db).android?.assetlinks;
      const body = typeof v === 'string' && v.trim() ? v : '[]';
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
      return res.end(body);
    }
    if (url.pathname === '/sw.js') {
      const f = path.join(DIST_DIR, 'sw.js');
      if (fs.existsSync(f)) return serveFile(res, f, { cache: 'no-cache' }); // always check for a new version
    }

    // React app (built files) with single-page-app fallback to index.html
    const f = url.pathname === '/' ? null : safeJoin(DIST_DIR, url.pathname);
    if (f && fs.existsSync(f) && fs.statSync(f).isFile()) {
      return serveFile(res, f, { cache: url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=300' });
    }
    const index = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(index)) {
      // The admin pages use the "YES Print Admin" app manifest, so PWABuilder / Add to Home screen make the admin app from /admin
      if (url.pathname.startsWith('/admin')) {
        const html = fs.readFileSync(index, 'utf8').replace('/manifest.webmanifest', '/manifest-admin.webmanifest');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(html);
      }
      return serveFile(res, index, { cache: 'no-cache' });
    }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('API is running. Build the website with:  cd client && npm install && npm run build');
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : err.message });
    else res.end();
  }
});

server.listen(PORT, () => {
  console.log(`YES Print store running on http://localhost:${PORT}  (online payments: ${gateway.isEnabled() ? `Razorpay ${gateway.mode()} mode` : 'off'})`);
});
