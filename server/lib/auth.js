import crypto from 'node:crypto';
import { fail } from './http.js';

const TOKEN_DAYS = 30;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  const [algo, saltB64, hashB64] = String(stored).split('$');
  if (algo !== 'scrypt') return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function signToken(payload, secret) {
  const body = b64url(JSON.stringify({ ...payload, exp: Date.now() + TOKEN_DAYS * 864e5 }));
  const sig = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyToken(token, secret) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = b64url(crypto.createHmac('sha256', secret).update(body).digest());
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

/** Resolve the logged-in user from the Authorization header. */
export function currentUser(req, db, secret) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  const data = verifyToken(token, secret);
  if (!data) return null;
  const u = db.prepare('SELECT id, name, email, phone, role, address, active FROM users WHERE id = ?').get(data.uid);
  if (!u || u.active === 0) return null;
  return { ...u, address: u.address ? JSON.parse(u.address) : null };
}

export const requireUser = (ctx) => ctx.user || fail(401, 'Please log in');
export const requireAdmin = (ctx) => (ctx.user?.role === 'admin' ? ctx.user : fail(403, 'Admin access only'));
/** Admins and designers (team members). */
export const requireStaff = (ctx) => (['admin', 'designer'].includes(ctx.user?.role) ? ctx.user : fail(403, 'Team access only'));
