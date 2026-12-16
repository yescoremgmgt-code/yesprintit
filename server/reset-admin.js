// Reset (or create) an admin login.
// Usage:  node server/reset-admin.js <email> <new-password>
// Works on the same data folder as the store (DATA_DIR, default ./data).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './lib/db.js';
import { hashPassword } from './lib/auth.js';

const [email, password] = process.argv.slice(2);
if (!email || !password) {
  console.log('Usage: node server/reset-admin.js <email> <new-password>');
  process.exit(1);
}
if (password.length < 8) {
  console.log('Password must be at least 8 characters.');
  process.exit(1);
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const db = openDb(path.join(DATA_DIR, 'store.db'));
const e = email.trim().toLowerCase();
const u = db.prepare('SELECT id FROM users WHERE email = ?').get(e);
if (u) {
  db.prepare("UPDATE users SET password_hash = ?, role = 'admin', active = 1 WHERE id = ?").run(hashPassword(password), u.id);
  console.log(`Done. ${e} is an admin and the password has been changed.`);
} else {
  db.prepare("INSERT INTO users (name, email, phone, password_hash, role) VALUES ('Admin', ?, '', ?, 'admin')").run(e, hashPassword(password));
  console.log(`Done. New admin login created: ${e}`);
}
const admins = db.prepare("SELECT email FROM users WHERE role = 'admin'").all().map((x) => x.email);
console.log('Admin logins on this store:', admins.join(', '));
