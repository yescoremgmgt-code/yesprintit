import { DatabaseSync } from 'node:sqlite';
import { PRODUCTS, TEMPLATES, DEFAULT_SETTINGS } from '../seed-data.js';
import { TAXONOMY_SCHEMA, migrateTaxonomy } from './taxonomy.js';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  address TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  short TEXT DEFAULT '',
  description TEXT DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  weight_g REAL NOT NULL DEFAULT 10,
  options TEXT NOT NULL DEFAULT '[]',
  slabs TEXT NOT NULL DEFAULT '[]',
  uses_templates INTEGER NOT NULL DEFAULT 0,
  allow_upload INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  featured INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  hsn TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  industry TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  kind TEXT NOT NULL,            -- image (public) | design | proof (private)
  original_name TEXT,
  stored_name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  order_no TEXT UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  items TEXT NOT NULL,
  address TEXT NOT NULL,
  notes TEXT DEFAULT '',
  subtotal REAL NOT NULL,
  design_charges REAL NOT NULL DEFAULT 0,
  shipping REAL NOT NULL DEFAULT 0,
  shipping_zone TEXT,
  gst REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL,
  payment_mode TEXT NOT NULL,     -- cod | advance
  advance_due REAL NOT NULL DEFAULT 0,
  amount_paid REAL NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL,   -- cod_pending | advance_pending | advance_paid | paid | refunded
  status TEXT NOT NULL,           -- placed | proof_sent | changes_requested | approved | printing | dispatched | delivered | cancelled
  proofs TEXT NOT NULL DEFAULT '[]',
  history TEXT NOT NULL DEFAULT '[]',
  tracking TEXT DEFAULT '',
  gateway_order_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const JSON_COLS = {
  products: ['images', 'options', 'slabs', 'profession_ids'],
  templates: ['images', 'image_labels', 'tags'],
  orders: ['items', 'address', 'proofs', 'history', 'payment_plan'],
  users: ['address'],
};

/** Parse JSON columns of a row for the given table. */
export function parseRow(table, row) {
  if (!row) return row;
  const out = { ...row };
  for (const c of JSON_COLS[table] || []) {
    if (typeof out[c] === 'string') {
      try {
        out[c] = JSON.parse(out[c]);
      } catch {
        out[c] = null;
      }
    }
  }
  return out;
}

/** Add a column to an existing database if it isn't there yet (safe upgrades of old data). */
function addColumn(db, table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}

function migrate(db) {
  addColumn(db, 'templates', 'image_labels', "TEXT NOT NULL DEFAULT '[]'");
  addColumn(db, 'templates', 'tags', "TEXT NOT NULL DEFAULT '[]'");
  addColumn(db, 'templates', 'status', "TEXT NOT NULL DEFAULT 'approved'"); // approved | pending | rejected
  addColumn(db, 'templates', 'uploaded_by', 'INTEGER');
  addColumn(db, 'templates', 'review_note', "TEXT NOT NULL DEFAULT ''");
  addColumn(db, 'users', 'active', 'INTEGER NOT NULL DEFAULT 1');
  db.exec(TAXONOMY_SCHEMA);
  addColumn(db, 'products', 'category_id', 'INTEGER');
  addColumn(db, 'products', 'profession_ids', "TEXT NOT NULL DEFAULT '[]'");
  addColumn(db, 'templates', 'profession_id', 'INTEGER');
  // customer reviews — one per product per delivered order
  db.exec(`CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL,
    order_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(order_id, product_id)
  );
  CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);`);
  // login with mobile number: 10-digit number kept in phone_norm
  addColumn(db, 'users', 'phone_norm', 'TEXT');
  for (const u of db.prepare("SELECT id, phone FROM users WHERE phone_norm IS NULL AND phone IS NOT NULL AND phone != ''").all()) {
    db.prepare('UPDATE users SET phone_norm = ? WHERE id = ?').run(normPhone(u.phone) || null, u.id);
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone_norm)');
  // cart, recently viewed and searches saved on the customer's account (any phone / computer)
  db.exec(`CREATE TABLE IF NOT EXISTS user_data (
    user_id INTEGER PRIMARY KEY,
    cart TEXT NOT NULL DEFAULT '[]',
    recent TEXT NOT NULL DEFAULT '[]',
    searches TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  // payment stages per order + every payment received (online or recorded by admin)
  addColumn(db, 'orders', 'payment_plan', 'TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL,
    stage_id TEXT,
    amount REAL NOT NULL,
    method TEXT NOT NULL,                -- razorpay | cash | upi | bank | cheque | other
    status TEXT NOT NULL,                -- created | paid | failed
    gateway_order_id TEXT,
    gateway_payment_id TEXT,
    pay_method TEXT DEFAULT '',          -- upi / card / netbanking / wallet (from Razorpay)
    reference TEXT DEFAULT '',
    note TEXT DEFAULT '',
    created_by TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    paid_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_gw ON payments(gateway_order_id) WHERE gateway_order_id IS NOT NULL;`);
}

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);

  const count = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  if (count === 0) seed(db);

  // Make sure every settings group exists (new groups added in later versions get defaults).
  const ins = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) ins.run(k, JSON.stringify(v));
  migrateTaxonomy(db); // one-time: product categories & professions
  // fix the old default address text ("SCO 1213" -> "SCO 12 & 13"), only if it was never edited
  const biz = db.prepare("SELECT value FROM settings WHERE key = 'business'").get();
  if (biz && biz.value.includes('"SCO 1213, Sai Market, Dhakoli, Zirakpur, Punjab"')) {
    db.prepare("UPDATE settings SET value = ? WHERE key = 'business'").run(biz.value.replace('"SCO 1213, Sai Market, Dhakoli, Zirakpur, Punjab"', '"SCO 12 & 13, Sai Market, Dhakoli, Zirakpur, Punjab"'));
  }
  return db;
}

function seed(db) {
  const insP = db.prepare(`INSERT INTO products
    (slug, name, category, short, description, weight_g, options, slabs, uses_templates, featured, sort, hsn)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  PRODUCTS.forEach((p, i) =>
    insP.run(p.slug, p.name, p.category, p.short, p.description, p.weight_g, JSON.stringify(p.options), JSON.stringify(p.slabs), p.uses_templates, p.featured, i, p.hsn || ''),
  );
  const idBySlug = Object.fromEntries(db.prepare('SELECT id, slug FROM products').all().map((r) => [r.slug, r.id]));
  const insT = db.prepare('INSERT INTO templates (product_id, name, industry, sort) VALUES (?, ?, ?, ?)');
  TEMPLATES.forEach(([slug, name, industry], i) => insT.run(idBySlug[slug], name, industry, i));
}

export function getSettings(db) {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = JSON.parse(r.value);
  return out;
}

export function saveSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

/** Run fn inside a transaction. */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}


/** "+91 98765-43210" / "098765 43210" / "9876543210" -> "9876543210"; '' if it is not an Indian mobile number. */
export function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? d : '';
}
