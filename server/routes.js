import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRouter, fail, readBody, readJson } from './lib/http.js';
import { parseRow, getSettings, saveSetting, tx, normPhone } from './lib/db.js';
import { hashPassword, verifyPassword, signToken, requireUser, requireAdmin, requireStaff } from './lib/auth.js';
import { priceLine, orderTotals, shippingQuote, round2 } from '../shared/pricing.js';
import { buildPlan, legacyPlan, applyAmount, planTotals, paymentStatusOf, stageLeft, DUE_LABEL } from '../shared/payplan.js';
import { syncNames } from './lib/taxonomy.js';

export const ORDER_STATUSES = ['placed', 'proof_sent', 'changes_requested', 'approved', 'printing', 'ready', 'dispatched', 'delivered', 'cancelled'];
export const PAYMENT_STATUSES = ['cod_pending', 'advance_pending', 'advance_paid', 'paid', 'refunded'];

const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
const DESIGN_EXT = ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.cdr', '.ai', '.psd', '.eps', '.svg', '.zip', '.tif', '.tiff'];
const MAX_UPLOAD = 25 * 1024 * 1024;

const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const str = (v, max = 500) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
const now = () => new Date().toISOString();

export function buildRoutes({ db, secret, dirs, gateway, backup }) {
  const r = createRouter();
  const loginAttempts = new Map(); // ip -> {count, until}

  // ---------- helpers ----------
  const getProduct = (where, val) => parseRow('products', db.prepare(`SELECT * FROM products WHERE ${where} = ?`).get(val));
  const PAY_COLS = 'id, stage_id, amount, method, status, gateway_payment_id, pay_method, reference, note, created_by, created_at, paid_at';
  // every order carries its payment stages + the payments received
  const withPlan = (o) => {
    if (!o) return o;
    if (!Array.isArray(o.payment_plan) || !o.payment_plan.length) o.payment_plan = legacyPlan(o);
    o.payments = db.prepare(`SELECT ${PAY_COLS} FROM payments WHERE order_id = ? AND status = 'paid' ORDER BY id`).all(o.id);
    return o;
  };
  const getOrder = (no) => withPlan(parseRow('orders', db.prepare('SELECT * FROM orders WHERE order_no = ?').get(no)));
  const getOrderById = (id) => withPlan(parseRow('orders', db.prepare('SELECT * FROM orders WHERE id = ?').get(id)));
  // accounts made with only a mobile number keep a hidden placeholder email (the email column must be unique)
  const NO_EMAIL = '@no-email.yesprint';
  const realEmail = (e) => (e && !String(e).endsWith(NO_EMAIL) ? e : '');
  const customerOf = (id) => {
    const c = db.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').get(id);
    return c && { ...c, email: realEmail(c.email) };
  };
  const userOut = (u) => ({ id: u.id, name: u.name, email: realEmail(u.email), phone: u.phone, role: u.role, address: u.address || null });
  const tokenFor = (u) => signToken({ uid: u.id }, secret);
  // average star rating from real (visible) customer reviews
  const ratingMap = () => {
    const m = {};
    for (const r of db.prepare('SELECT product_id, AVG(rating) a, COUNT(*) n FROM reviews WHERE hidden = 0 GROUP BY product_id').all()) {
      m[r.product_id] = { avg: Math.round(r.a * 10) / 10, count: r.n };
    }
    return m;
  };
  const withRatings = (list) => {
    const m = ratingMap();
    return list.map((p) => ({ ...p, rating: m[p.id] || { avg: 0, count: 0 } }));
  };
  // "Rahul Sharma" -> "Rahul S."
  const shortName = (n) => {
    const parts = String(n || 'Customer').trim().split(/\s+/);
    return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
  };

  function addressFrom(a) {
    const out = {
      name: str(a?.name, 100),
      phone: str(a?.phone, 20),
      line1: str(a?.line1, 200),
      line2: str(a?.line2, 200),
      city: str(a?.city, 80),
      state: str(a?.state, 80),
      pincode: str(a?.pincode, 6),
      gstin: str(a?.gstin, 15).toUpperCase(),
      company: str(a?.company, 120),
    };
    if (!out.name || !out.line1 || !out.city || !out.state) fail(400, 'Please complete the delivery address');
    if (!/^[6-9][0-9]{9}$/.test(out.phone.replace(/^\+?91/, '').replace(/\D/g, ''))) fail(400, 'Enter a valid 10-digit mobile number');
    if (!/^[1-9][0-9]{5}$/.test(out.pincode)) fail(400, 'Enter a valid 6-digit pincode');
    if (out.gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(out.gstin)) fail(400, 'GSTIN looks incorrect');
    return out;
  }

  /** Validate and price cart items. strict = check design files/details (for real orders). */
  function buildLines(items, settings, user, strict) {
    if (!Array.isArray(items) || !items.length) fail(400, 'Your cart is empty');
    if (items.length > 50) fail(400, 'Too many items in one order');
    let weight = 0;
    const lines = items.map((it, idx) => {
      const p = getProduct('id', Number(it.product_id));
      if (!p || !p.active) fail(400, `Item ${idx + 1}: product is no longer available`);
      const mode = it.design?.mode;
      if (mode !== 'template' && mode !== 'upload') fail(400, `${p.name}: choose a template or upload your design`);
      let priced;
      try {
        priced = priceLine(p, { qty: it.qty, options: it.options, designMode: mode }, settings);
      } catch (e) {
        fail(400, `${p.name}: ${e.message}`);
      }
      if (priced.qty > 1_000_000) fail(400, `${p.name}: quantity too large`);
      const design = { mode };
      if (mode === 'template') {
        if (!p.uses_templates) fail(400, `${p.name}: templates are not available, please upload your design`);
        const t = parseRow('templates', db.prepare("SELECT * FROM templates WHERE id = ? AND product_id = ? AND active = 1 AND status = 'approved'").get(Number(it.design.template_id), p.id));
        if (!t) fail(400, `${p.name}: please choose a template`);
        design.template_id = t.id;
        design.template_name = t.name;
        design.template_image = t.images?.[0] || null;
        design.details = str(it.design.details, 3000);
        if (strict && design.details.length < 5) fail(400, `${p.name}: add the details to print on the template (name, clinic, address, phone…)`);
        if (it.design.logo_file_id) design.logo = checkFile(it.design.logo_file_id, user, strict);
      } else {
        if (!p.allow_upload) fail(400, `${p.name}: design upload is not available`);
        if (strict) design.file = checkFile(it.design.file_id, user, true);
        else design.file = it.design.file_id ? { id: it.design.file_id, name: str(it.design.file_name, 200) } : null;
        design.instructions = str(it.design.instructions, 2000);
      }
      weight += priced.weight_g;
      return {
        product_id: p.id,
        product_name: p.name,
        slug: p.slug,
        hsn: p.hsn || '',
        image: p.images?.[0] || null,
        ...priced,
        design,
      };
    });
    return { lines, weight: round2(weight) };
  }

  function checkFile(id, user, strict) {
    const f = db.prepare("SELECT * FROM files WHERE id = ? AND kind = 'design'").get(String(id || ''));
    if (!f) {
      if (strict) fail(400, 'Please upload your design file');
      return null;
    }
    if (strict && f.user_id !== user.id) fail(403, 'Design file not found');
    return { id: f.id, name: f.original_name, size: f.size };
  }

  function quoteCart(body, user, strict) {
    const settings = getSettings(db);
    const { lines, weight } = buildLines(body.items, settings, user, strict);
    let shipping = null;
    if (body.pincode) {
      const pre = orderTotals(lines, 0, settings);
      shipping = shippingQuote(body.pincode, weight, pre.subtotal + pre.design_charges, settings.shipping);
      if (!shipping.ok) fail(400, shipping.error);
    }
    const totals = orderTotals(lines, shipping?.amount || 0, settings);
    return { lines, weight, shipping, totals, plan: buildPlan(totals.total, settings.payment, body.pay_choice), settings };
  }

  function pushHistory(order, by, event) {
    return [...(order.history || []), { at: now(), by, event }];
  }

  function updateOrder(order, fields) {
    const keys = Object.keys(fields);
    const sql = `UPDATE orders SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`;
    const vals = keys.map((k) => (typeof fields[k] === 'object' && fields[k] !== null ? JSON.stringify(fields[k]) : fields[k]));
    db.prepare(sql).run(...vals, now(), order.id);
    return getOrder(order.order_no);
  }

  // ---------- public ----------
  r.get('/api/health', () => ({ ok: true }));

  r.get('/api/config', () => {
    const s = getSettings(db);
    return {
      business: s.business,
      payment: s.payment,
      tax: s.tax,
      design: s.design,
      shipping: s.shipping,
      homepage: s.homepage,
      app: appInfo(),
      gateway: gateway.publicConfig(),
      categories: db.prepare('SELECT DISTINCT category FROM products WHERE active = 1 ORDER BY category').all().map((x) => x.category),
      // Industries that have live templates, in the order set in Admin → Templates → Industries
      industries: (() => {
        const used = db.prepare("SELECT DISTINCT industry FROM templates WHERE active = 1 AND status = 'approved' AND industry != ''").all().map((x) => x.industry);
        const list = s.industries || [];
        return [...list.filter((i) => used.includes(i)), ...used.filter((i) => !list.includes(i)).sort()];
      })(),
    };
  });

  r.get('/api/products', ({ query }) => {
    let sql = 'SELECT * FROM products WHERE active = 1';
    const args = [];
    if (query.get('category')) {
      sql += ' AND category = ?';
      args.push(query.get('category'));
    }
    if (query.get('q')) {
      sql += ' AND (name LIKE ? OR short LIKE ? OR category LIKE ?)';
      const q = `%${query.get('q')}%`;
      args.push(q, q, q);
    }
    if (query.get('featured')) sql += ' AND featured = 1';
    sql += ' ORDER BY sort, id';
    return withRatings(db.prepare(sql).all(...args).map((p) => parseRow('products', p)));
  });

  r.get('/api/products/:slug', ({ params }) => {
    const p = getProduct('slug', params.slug);
    if (!p || !p.active) fail(404, 'Product not found');
    p.templates = db.prepare("SELECT * FROM templates WHERE product_id = ? AND active = 1 AND status = 'approved' ORDER BY sort, id").all(p.id).map((t) => parseRow('templates', t));
    p.rating = ratingMap()[p.id] || { avg: 0, count: 0 };
    return p;
  });

  // Visible reviews of a product + star breakdown
  r.get('/api/products/:slug/reviews', ({ params }) => {
    const p = getProduct('slug', params.slug);
    if (!p || !p.active) fail(404, 'Product not found');
    const list = db.prepare('SELECT name, rating, comment, created_at FROM reviews WHERE product_id = ? AND hidden = 0 ORDER BY id DESC LIMIT 100').all(p.id);
    const stars = [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: db.prepare('SELECT COUNT(*) n FROM reviews WHERE product_id = ? AND hidden = 0 AND rating = ?').get(p.id, n).n }));
    return { rating: ratingMap()[p.id] || { avg: 0, count: 0 }, stars, reviews: list };
  });

  r.get('/api/templates', ({ query }) => {
    let sql = `SELECT t.*, p.slug AS product_slug, p.name AS product_name FROM templates t
      JOIN products p ON p.id = t.product_id WHERE t.active = 1 AND t.status = 'approved' AND p.active = 1`;
    const args = [];
    if (query.get('industry')) {
      sql += ' AND t.industry = ?';
      args.push(query.get('industry'));
    }
    if (query.get('q')) {
      sql += ' AND (t.name LIKE ? OR t.industry LIKE ?)';
      args.push(`%${query.get('q')}%`, `%${query.get('q')}%`);
    }
    sql += ' ORDER BY t.sort, t.id';
    return db.prepare(sql).all(...args).map((t) => parseRow('templates', t));
  });

  // ---------- categories & professions ----------
  const nodeOut = (n) => ({ id: n.id, kind: n.kind, parent_id: n.parent_id, name: n.name, image: n.image, sort: n.sort, active: !!n.active });
  const nodes = (activeOnly) =>
    db.prepare(`SELECT * FROM taxonomy ${activeOnly ? 'WHERE active = 1' : ''} ORDER BY sort, id`).all().map(nodeOut);

  r.get('/api/taxonomy', () => {
    const all = nodes(true);
    return { categories: all.filter((n) => n.kind === 'category'), professions: all.filter((n) => n.kind === 'profession') };
  });

  // Everything the "Shop by category / profession" screens need, in one request
  r.get('/api/catalog', () => {
    const all = nodes(true);
    const products = withRatings(db.prepare('SELECT * FROM products WHERE active = 1 ORDER BY sort, id').all().map((p) => parseRow('products', p)));
    const templates = db.prepare(`SELECT t.*, p.slug AS product_slug, p.name AS product_name FROM templates t
      JOIN products p ON p.id = t.product_id WHERE t.active = 1 AND t.status = 'approved' AND p.active = 1 ORDER BY t.sort, t.id`).all()
      .map((t) => parseRow('templates', t));
    return { categories: all.filter((n) => n.kind === 'category'), professions: all.filter((n) => n.kind === 'profession'), products, templates };
  });

  r.post('/api/cart/price', async (ctx) => {
    const body = await readJson(ctx.req);
    const { lines, weight, shipping, totals, plan } = quoteCart(body, ctx.user, false);
    return { lines, weight, shipping, totals, plan };
  });

  // ---------- auth ----------
  r.post('/api/auth/register', async (ctx) => {
    const b = await readJson(ctx.req);
    const name = str(b.name, 100);
    const email = str(b.email, 200).toLowerCase();
    const phone = normPhone(b.phone);
    const password = String(b.password || '');
    if (name.length < 2) fail(400, 'Enter your name');
    if (!phone) fail(400, 'Enter a valid 10-digit mobile number');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email, or leave it empty');
    if (password.length < 8) fail(400, 'Password must be at least 8 characters');
    if (db.prepare('SELECT id FROM users WHERE phone_norm = ?').get(phone)) fail(409, 'An account with this mobile number already exists — please log in');
    if (email && db.prepare('SELECT id FROM users WHERE email = ?').get(email)) fail(409, 'An account with this email already exists — please log in');
    const res = db.prepare('INSERT INTO users (name, email, phone, phone_norm, password_hash) VALUES (?, ?, ?, ?, ?)')
      .run(name, email || `${phone}${NO_EMAIL}`, phone, phone, hashPassword(password));
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(res.lastInsertRowid);
    return { token: tokenFor(u), user: userOut(parseRow('users', u)) };
  });

  r.post('/api/auth/login', async (ctx) => {
    const ip = ctx.req.socket.remoteAddress || 'x';
    const a = loginAttempts.get(ip);
    if (a && a.count >= 10 && a.until > Date.now()) fail(429, 'Too many attempts. Try again in 15 minutes.');
    const b = await readJson(ctx.req);
    // "login" = mobile number or email (older app versions send "email")
    const id = str(b.login || b.email, 200).trim();
    const pw = String(b.password || '');
    const candidates = id.includes('@')
      ? db.prepare('SELECT * FROM users WHERE email = ?').all(id.toLowerCase())
      : normPhone(id) ? db.prepare('SELECT * FROM users WHERE phone_norm = ? ORDER BY id').all(normPhone(id)) : [];
    const u = candidates.find((c) => verifyPassword(pw, c.password_hash));
    if (!u) {
      const cur = a && a.until > Date.now() ? a : { count: 0, until: Date.now() + 15 * 60e3 };
      cur.count++;
      loginAttempts.set(ip, cur);
      fail(401, 'Wrong mobile number / email or password');
    }
    loginAttempts.delete(ip);
    if (u.active === 0) fail(403, 'This account has been switched off. Please contact the admin.');
    return { token: tokenFor(u), user: userOut(parseRow('users', u)) };
  });

  r.get('/api/auth/me', (ctx) => userOut(requireUser(ctx)));

  r.put('/api/auth/me', async (ctx) => {
    const user = requireUser(ctx);
    const b = await readJson(ctx.req);
    const name = str(b.name, 100) || user.name;
    let phone = user.phone;
    if (b.phone !== undefined && str(b.phone, 20) !== user.phone) {
      phone = normPhone(b.phone);
      if (!phone) fail(400, 'Enter a valid 10-digit mobile number');
      if (db.prepare('SELECT id FROM users WHERE phone_norm = ? AND id != ?').get(phone, user.id)) fail(409, 'Another account already uses this mobile number');
    }
    if (b.email !== undefined) {
      const email = str(b.email, 200).toLowerCase();
      if (email && email !== realEmail(user.email)) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email, or leave it empty');
        if (db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, user.id)) fail(409, 'Another account already uses this email');
        db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, user.id);
        user.email = email;
      } else if (!email && realEmail(user.email) && normPhone(phone)) {
        user.email = `${normPhone(phone)}${NO_EMAIL}`; // removed their email: keep logging in by mobile
        db.prepare('UPDATE users SET email = ? WHERE id = ?').run(user.email, user.id);
      }
    }
    const address = b.address ? addressFrom(b.address) : user.address;
    db.prepare('UPDATE users SET name = ?, phone = ?, phone_norm = ?, address = ? WHERE id = ?').run(name, phone, normPhone(phone) || null, address ? JSON.stringify(address) : null, user.id);
    if (b.new_password) {
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
      if (!verifyPassword(String(b.current_password || ''), row.password_hash)) fail(400, 'Current password is wrong');
      if (String(b.new_password).length < 8) fail(400, 'New password must be at least 8 characters');
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(b.new_password)), user.id);
    }
    return userOut({ ...user, name, phone, address });
  });

  // ---------- cart, recently viewed & searches, saved on the account ----------
  const parseList = (v) => {
    try {
      const a = JSON.parse(v || '[]');
      return Array.isArray(a) ? a : [];
    } catch {
      return [];
    }
  };
  const getUserData = (uid) => {
    const r = db.prepare('SELECT * FROM user_data WHERE user_id = ?').get(uid);
    return { cart: parseList(r?.cart), recent: parseList(r?.recent), searches: parseList(r?.searches) };
  };
  r.get('/api/me/data', (ctx) => getUserData(requireUser(ctx).id));
  r.put('/api/me/data', async (ctx) => {
    const user = requireUser(ctx);
    const b = await readJson(ctx.req, 512 * 1024);
    const cur = getUserData(user.id);
    if (Array.isArray(b.cart)) {
      cur.cart = b.cart.slice(0, 50).filter((x) => x && typeof x === 'object' && Number(x.product_id) && JSON.stringify(x).length < 8000);
    }
    if (Array.isArray(b.recent)) cur.recent = [...new Set(b.recent.map((x) => str(x, 120)).filter(Boolean))].slice(0, 20);
    if (Array.isArray(b.searches)) cur.searches = [...new Set(b.searches.map((x) => str(x, 80).trim()).filter(Boolean))].slice(0, 20);
    db.prepare(`INSERT INTO user_data (user_id, cart, recent, searches, updated_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET cart = excluded.cart, recent = excluded.recent, searches = excluded.searches, updated_at = CURRENT_TIMESTAMP`)
      .run(user.id, JSON.stringify(cur.cart), JSON.stringify(cur.recent), JSON.stringify(cur.searches));
    return cur;
  });

  // ---------- files ----------
  r.post('/api/uploads', async (ctx) => {
    const kind = ctx.query.get('kind') || 'design';
    if (kind === 'design') requireUser(ctx);
    else if (kind === 'image') requireStaff(ctx);
    else if (kind === 'proof') requireAdmin(ctx);
    else fail(400, 'Unknown upload type');
    const original = str(decodeURIComponent(ctx.req.headers['x-file-name'] || 'file'), 200);
    const ext = path.extname(original).toLowerCase();
    const allowed = kind === 'image' ? IMAGE_EXT : DESIGN_EXT;
    if (!allowed.includes(ext)) fail(400, `File type ${ext || '(none)'} not allowed. Allowed: ${allowed.join(', ')}`);
    const buf = await readBody(ctx.req, MAX_UPLOAD);
    if (!buf.length) fail(400, 'Empty file');
    const id = crypto.randomBytes(12).toString('hex');
    const stored = id + ext;
    const dir = kind === 'image' ? dirs.publicUploads : dirs.privateUploads;
    fs.writeFileSync(path.join(dir, stored), buf);
    db.prepare('INSERT INTO files (id, user_id, kind, original_name, stored_name, mime, size) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id, ctx.user.id, kind, original, stored, str(ctx.req.headers['content-type'], 100), buf.length,
    );
    return { id, name: original, size: buf.length, url: kind === 'image' ? `/uploads/${stored}` : null };
  });

  // Private files (designs, proofs) — owner or admin only. Returned as a stream by the server.
  r.get('/api/files/:id', (ctx) => {
    const user = requireUser(ctx);
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(ctx.params.id);
    if (!f || f.kind === 'image') fail(404, 'File not found');
    if (user.role !== 'admin' && f.user_id !== user.id) fail(404, 'File not found');
    return { __file: path.join(dirs.privateUploads, f.stored_name), name: f.original_name, mime: f.mime };
  });

  // Short-lived signed link for a private file — used by the Android apps, which open files in the phone's browser.
  const fileSig = (id, exp) => crypto.createHmac('sha256', secret).update(`file:${id}:${exp}`).digest('base64url');

  r.post('/api/files/:id/link', (ctx) => {
    const user = requireUser(ctx);
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(ctx.params.id);
    if (!f || f.kind === 'image') fail(404, 'File not found');
    if (user.role !== 'admin' && f.user_id !== user.id) fail(404, 'File not found');
    const exp = Date.now() + 10 * 60e3;
    return { url: `/api/files/${f.id}/d?exp=${exp}&sig=${fileSig(f.id, exp)}` };
  });

  r.get('/api/files/:id/d', (ctx) => {
    const exp = Number(ctx.query.get('exp'));
    const sig = String(ctx.query.get('sig') || '');
    const expected = fileSig(ctx.params.id, exp);
    if (!(exp > Date.now()) || sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      fail(403, 'This download link has expired. Please open the file again from the app.');
    }
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(ctx.params.id);
    if (!f || f.kind === 'image') fail(404, 'File not found');
    return { __file: path.join(dirs.privateUploads, f.stored_name), name: f.original_name, mime: f.mime };
  });

  // ---------- orders (customer) ----------
  r.post('/api/orders', async (ctx) => {
    const user = requireUser(ctx);
    const b = await readJson(ctx.req);
    const address = addressFrom(b.address);
    const choice = b.pay_choice === 'online' ? 'online' : 'cod';
    const { lines, shipping, totals, plan } = quoteCart({ items: b.items, pincode: address.pincode, pay_choice: choice }, user, true);
    if (plan.mode === 'online' && !gateway.isEnabled()) fail(400, 'Online payment is not available right now. Please choose Cash on Delivery.');
    const status = paymentStatusOf(plan.stages, plan.mode);
    const firstDue = plan.stages[0]?.due === 'order' ? plan.stages[0].amount : 0;
    const order = tx(db, () => {
      const res = db.prepare(`INSERT INTO orders
        (user_id, items, address, notes, subtotal, design_charges, shipping, shipping_zone, gst, total, payment_mode, advance_due, payment_status, status, history, payment_plan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed', ?, ?)`).run(
        user.id, JSON.stringify(lines), JSON.stringify(address), str(b.notes, 1000),
        totals.subtotal, totals.design_charges, totals.shipping, shipping.zone, totals.gst, totals.total,
        plan.mode, firstDue, status, JSON.stringify([{ at: now(), by: 'customer', event: 'Order placed' }]), JSON.stringify(plan.stages),
      );
      const d = new Date();
      const no = `YP${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(res.lastInsertRowid).padStart(5, '0')}`;
      db.prepare('UPDATE orders SET order_no = ? WHERE id = ?').run(no, res.lastInsertRowid);
      if (b.save_address) db.prepare('UPDATE users SET address = ? WHERE id = ?').run(JSON.stringify(address), user.id);
      return getOrder(no);
    });
    return order;
  });

  r.get('/api/orders', (ctx) => {
    const user = requireUser(ctx);
    return db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(user.id).map((o) => parseRow('orders', o));
  });

  // Customer's payment history + what is due now, across all their orders
  r.get('/api/me/payments', (ctx) => {
    const user = requireUser(ctx);
    const orders = db.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC").all(user.id).map((o) => withPlan(parseRow('orders', o)));
    const payments = [];
    const due = [];
    let paid = 0;
    let left = 0;
    for (const o of orders) {
      const label = Object.fromEntries((o.payment_plan || []).map((s) => [s.id, s.label]));
      for (const p of o.payments) payments.push({ ...p, order_no: o.order_no, stage: label[p.stage_id] || (p.stage_id === 'all' ? 'Full balance' : '') });
      if (o.status === 'cancelled' || o.payment_status === 'refunded') continue;
      const t = planTotals(o.payment_plan, o.status);
      paid += t.paid;
      left += t.left;
      if (t.dueNow > 0) due.push({ order_no: o.order_no, amount: t.dueNow, status: o.status, created_at: o.created_at });
    }
    payments.sort((a, b) => String(b.paid_at || b.created_at).localeCompare(String(a.paid_at || a.created_at)));
    return { payments, due, totals: { paid: round2(paid), left: round2(left), due_now: round2(due.reduce((x, d) => x + d.amount, 0)) } };
  });

  const myOrder = (ctx) => {
    const user = requireUser(ctx);
    const o = getOrder(ctx.params.no);
    if (!o || (o.user_id !== user.id && user.role !== 'admin')) fail(404, 'Order not found');
    return o;
  };

  r.get('/api/orders/:no', async (ctx) => {
    const o = myOrder(ctx);
    return (await reconcile(o)) ? getOrder(o.order_no) : o;
  });

  // Reviews: a customer can rate each product of an order once it is delivered (and edit later)
  r.get('/api/orders/:no/reviews', (ctx) => {
    const o = myOrder(ctx);
    return db.prepare('SELECT product_id, rating, comment, hidden, updated_at FROM reviews WHERE order_id = ?').all(o.id);
  });
  r.post('/api/orders/:no/reviews', async (ctx) => {
    const o = myOrder(ctx);
    const user = requireUser(ctx);
    if (o.user_id !== user.id) fail(403, 'Only the customer who placed this order can rate it');
    if (o.status !== 'delivered') fail(400, 'You can rate products once your order is delivered');
    const b = await readJson(ctx.req);
    const product_id = Number(b.product_id);
    if (!o.items.some((l) => l.product_id === product_id)) fail(400, 'This product is not in this order');
    const rating = Math.round(Number(b.rating));
    if (!(rating >= 1 && rating <= 5)) fail(400, 'Choose 1 to 5 stars');
    const comment = str(b.comment, 1000);
    db.prepare(`INSERT INTO reviews (product_id, order_id, user_id, name, rating, comment) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(order_id, product_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment, updated_at = CURRENT_TIMESTAMP`)
      .run(product_id, o.id, user.id, shortName(user.name), rating, comment);
    return db.prepare('SELECT product_id, rating, comment, hidden, updated_at FROM reviews WHERE order_id = ?').all(o.id);
  });

  r.post('/api/orders/:no/proof', async (ctx) => {
    const o = myOrder(ctx);
    const b = await readJson(ctx.req);
    if (o.status !== 'proof_sent') fail(400, 'There is no proof waiting for your approval');
    if (b.action === 'approve') {
      return updateOrder(o, { status: 'approved', history: pushHistory(o, 'customer', 'Proof approved') });
    }
    if (b.action === 'changes') {
      const comment = str(b.comment, 2000);
      if (comment.length < 3) fail(400, 'Tell us what to change');
      return updateOrder(o, { status: 'changes_requested', history: pushHistory(o, 'customer', `Changes requested: ${comment}`) });
    }
    fail(400, 'Unknown action');
  });

  r.post('/api/orders/:no/cancel', (ctx) => {
    const o = myOrder(ctx);
    if (!['placed', 'proof_sent', 'changes_requested'].includes(o.status)) fail(400, 'This order is already in production and cannot be cancelled online. Please call us.');
    if (o.amount_paid > 0) fail(400, 'A payment has been received for this order. Please call us to cancel.');
    return updateOrder(o, { status: 'cancelled', history: pushHistory(o, 'customer', 'Cancelled by customer') });
  });

  // ---------- payments ----------
  /** Save new stages; amount_paid and the payment badge follow from them. */
  function savePlan(o, stages, extra = {}) {
    const fields = { payment_plan: stages, amount_paid: planTotals(stages, o.status).paid, ...extra };
    if (o.payment_status !== 'refunded') fields.payment_status = paymentStatusOf(stages, o.payment_mode);
    return updateOrder(o, fields);
  }

  /** Mark one payment row as received and add it to the order's stages. Safe to call twice. */
  function markPaid(paymentId, { amount, gateway_payment_id, pay_method, by }) {
    return tx(db, () => {
      const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId);
      if (!p || p.status === 'paid') return false;
      const amt = round2(amount ?? p.amount);
      db.prepare('UPDATE payments SET status = ?, amount = ?, gateway_payment_id = COALESCE(?, gateway_payment_id), pay_method = COALESCE(?, pay_method), paid_at = ? WHERE id = ?')
        .run('paid', amt, gateway_payment_id || null, pay_method || null, now(), p.id);
      const o = getOrderById(p.order_id);
      const stage = o.payment_plan.find((x) => x.id === p.stage_id);
      const how = p.method === 'razorpay' ? `online${pay_method ? ` (${pay_method})` : ''}` : `by ${p.method}`;
      const ref = gateway_payment_id || p.reference;
      savePlan(o, applyAmount(o.payment_plan, amt, stage ? stage.id : undefined), {
        history: pushHistory(o, by || 'customer', `Received ₹${amt.toLocaleString('en-IN')} ${how} — ${stage ? stage.label : 'balance'}${ref ? ` · ref ${ref}` : ''}`),
      });
      return true;
    });
  }

  /** A Razorpay payment entity: capture it if needed, then record it. */
  async function settleRazorpay(p, rp, by) {
    if (!rp || rp.order_id !== p.gateway_order_id) return false;
    if (rp.status === 'authorized') rp = await gateway.capture(rp.id, rp.amount);
    if (rp.status !== 'captured') return false;
    return markPaid(p.id, { amount: rp.amount / 100, gateway_payment_id: rp.id, pay_method: rp.method, by });
  }

  /** Ask Razorpay about payments started but not confirmed (customer closed the window, network dropped…). */
  const lastCheck = new Map();
  async function reconcile(o, force = false) {
    if (!gateway.isEnabled() || !o) return false;
    const rows = db.prepare("SELECT * FROM payments WHERE order_id = ? AND method = 'razorpay' AND status = 'created' AND gateway_order_id IS NOT NULL AND created_at >= datetime('now', '-7 days')").all(o.id);
    let changed = false;
    for (const p of rows) {
      if (!force && Date.now() - (lastCheck.get(p.id) || 0) < 20000) continue;
      lastCheck.set(p.id, Date.now());
      try {
        const list = await gateway.orderPayments(p.gateway_order_id);
        for (const rp of list.items || []) {
          if (['captured', 'authorized'].includes(rp.status) && (await settleRazorpay(p, rp, 'Razorpay'))) {
            changed = true;
            break;
          }
        }
      } catch (e) {
        console.log(`Payment check for ${o.order_no} failed: ${e.message}`);
      }
    }
    return changed;
  }

  // Customer starts an online payment: one stage (target = stage id) or everything left (target = 'all')
  r.post('/api/orders/:no/pay', async (ctx) => {
    const user = requireUser(ctx);
    const o = myOrder(ctx);
    if (!gateway.isEnabled()) fail(400, 'Online payment is not available yet. Please pay by UPI / bank transfer — our team will share details.');
    if (o.status === 'cancelled') fail(400, 'This order is cancelled');
    if (o.payment_status === 'refunded') fail(400, 'This order was refunded');
    const b = await readJson(ctx.req);
    const target = b.target === 'all' ? 'all' : String(b.target || '');
    const stage = o.payment_plan.find((x) => x.id === target);
    if (target !== 'all' && !stage) fail(400, 'Choose what to pay');
    const amount = target === 'all' ? planTotals(o.payment_plan, o.status).left : stageLeft(stage);
    if (!(amount > 0)) fail(400, 'Nothing left to pay here');
    if (amount < 1) fail(400, 'Amounts under ₹1 cannot be paid online');

    // re-use a payment the customer opened recently for the same amount
    let p = db.prepare("SELECT * FROM payments WHERE order_id = ? AND stage_id = ? AND amount = ? AND method = 'razorpay' AND status = 'created' AND gateway_order_id IS NOT NULL AND created_at >= datetime('now', '-12 hours') ORDER BY id DESC").get(o.id, target, amount);
    if (!p) {
      const id = db.prepare("INSERT INTO payments (order_id, stage_id, amount, method, status, created_by) VALUES (?, ?, ?, 'razorpay', 'created', ?)").run(o.id, target, amount, user.name || 'customer').lastInsertRowid;
      try {
        const g = await gateway.createOrder(amount, `${o.order_no}-${id}`, { order_no: o.order_no, stage: stage ? stage.label : 'Full balance' });
        db.prepare('UPDATE payments SET gateway_order_id = ? WHERE id = ?').run(g.gateway_order_id, id);
      } catch (e) {
        db.prepare('DELETE FROM payments WHERE id = ?').run(id);
        fail(502, e.message);
      }
      p = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
    }
    const biz = getSettings(db).business || {};
    return {
      key: gateway.publicConfig().key,
      amount: Math.round(amount * 100),
      amount_rupees: amount,
      currency: 'INR',
      gateway_order_id: p.gateway_order_id,
      name: biz.name || 'YES Print',
      description: `Order ${o.order_no} · ${stage ? stage.label : 'Full balance'}`,
      prefill: { name: o.address?.name || user.name, email: user.email, contact: o.address?.phone || user.phone },
    };
  });

  // Razorpay checkout finished in the browser
  r.post('/api/orders/:no/pay/verify', async (ctx) => {
    const o = myOrder(ctx);
    const b = await readJson(ctx.req);
    const p = db.prepare('SELECT * FROM payments WHERE order_id = ? AND gateway_order_id = ?').get(o.id, String(b.gateway_order_id || ''));
    if (!p) fail(400, 'Payment not found');
    if (p.status === 'paid') return getOrder(o.order_no);
    const payment_id = String(b.payment_id || '');
    if (!gateway.verifySignature({ gateway_order_id: p.gateway_order_id, payment_id, signature: String(b.signature || '') })) {
      fail(400, 'We could not confirm this payment. If money was deducted, it will be confirmed here automatically within a few minutes.');
    }
    let rp = null;
    try {
      rp = await gateway.fetchPayment(payment_id);
      if (rp.status === 'authorized') rp = await gateway.capture(rp.id, rp.amount);
    } catch (e) {
      console.log(`Razorpay lookup for ${payment_id} failed: ${e.message}`); // signature is valid, so record it anyway
    }
    if (rp && rp.status === 'failed') fail(400, 'The payment failed. No money was taken — please try again.');
    markPaid(p.id, { amount: rp?.amount ? rp.amount / 100 : undefined, gateway_payment_id: payment_id, pay_method: rp?.method, by: 'customer' });
    return getOrder(o.order_no);
  });

  // Razorpay → store (works once the store is online; set the URL + secret in the Razorpay dashboard)
  r.post('/api/payments/razorpay/webhook', async (ctx) => {
    const raw = await readBody(ctx.req, 1024 * 1024);
    if (!gateway.verifyWebhook(raw, String(ctx.req.headers['x-razorpay-signature'] || ''))) fail(400, 'Invalid signature');
    let ev;
    try {
      ev = JSON.parse(raw.toString('utf8'));
    } catch {
      fail(400, 'Invalid JSON');
    }
    const pay = ev?.payload?.payment?.entity;
    const orderId = pay?.order_id || ev?.payload?.order?.entity?.id;
    const p = orderId && db.prepare('SELECT * FROM payments WHERE gateway_order_id = ?').get(orderId);
    if (!p || !pay) return { ok: true, ignored: true };
    if (['payment.captured', 'payment.authorized', 'order.paid'].includes(ev.event)) {
      try {
        await settleRazorpay(p, pay, 'Razorpay');
      } catch (e) {
        console.log(`Webhook capture failed: ${e.message}`);
      }
    }
    return { ok: true };
  });

  // Admin: record cash/UPI received, request a stage, change stages, check Razorpay, refunds
  r.post('/api/admin/orders/:no/payments', async (ctx) => {
    const admin = requireAdmin(ctx);
    let o = getOrder(ctx.params.no);
    if (!o) fail(404, 'Order not found');
    const b = await readJson(ctx.req);
    const by = admin.name || 'admin';

    if (b.action === 'record') {
      const amount = round2(Number(b.amount));
      const left = planTotals(o.payment_plan, o.status).left;
      if (!(amount > 0)) fail(400, 'Enter the amount received');
      if (amount > left + 0.001) fail(400, `Only ₹${left.toLocaleString('en-IN')} is left to pay on this order`);
      const method = ['cash', 'upi', 'bank', 'cheque', 'other'].includes(b.method) ? b.method : 'other';
      const stage = o.payment_plan.find((x) => x.id === b.stage_id);
      const id = db.prepare("INSERT INTO payments (order_id, stage_id, amount, method, status, reference, note, created_by) VALUES (?, ?, ?, ?, 'created', ?, ?, ?)")
        .run(o.id, stage ? stage.id : 'all', amount, method, str(b.reference, 120), str(b.note, 300), by).lastInsertRowid;
      markPaid(id, { by });
    } else if (b.action === 'request') {
      const stage = o.payment_plan.find((x) => x.id === b.stage_id);
      if (!stage) fail(400, 'Payment stage not found');
      const stages = o.payment_plan.map((x) => (x.id === stage.id ? { ...x, requested_at: now() } : x));
      savePlan(o, stages, { history: pushHistory(o, by, `Payment requested: ${stage.label} ₹${stageLeft(stage).toLocaleString('en-IN')}`) });
    } else if (b.action === 'plan') {
      if (!Array.isArray(b.stages) || !b.stages.length || b.stages.length > 10) fail(400, 'Add 1 to 10 payment stages');
      const old = Object.fromEntries(o.payment_plan.map((x) => [x.id, x]));
      const used = new Set();
      let n = 0;
      const stages = b.stages.map((x) => {
        const prev = old[x.id];
        let id = prev ? x.id : '';
        if (!id) do id = `s${++n + o.payment_plan.length}`; while (old[id] || used.has(id));
        used.add(id);
        const amount = round2(Number(x.amount));
        if (!(amount >= 0)) fail(400, 'Every stage needs an amount');
        if (prev && amount < (prev.paid || 0)) fail(400, `"${prev.label}" already has ₹${prev.paid} paid — the amount cannot be lower`);
        return { id, label: str(x.label, 60) || 'Payment', amount, due: DUE_LABEL[x.due] ? x.due : 'manual', paid: prev ? prev.paid || 0 : 0, ...(prev?.requested_at ? { requested_at: prev.requested_at } : {}) };
      });
      for (const prev of o.payment_plan) if ((prev.paid || 0) > 0 && !used.has(prev.id)) fail(400, `"${prev.label}" has money received — it cannot be removed`);
      const sum = round2(stages.reduce((t, x) => t + x.amount, 0));
      if (Math.abs(sum - o.total) > 0.01) fail(400, `The stages add up to ₹${sum.toLocaleString('en-IN')} but the order total is ₹${o.total.toLocaleString('en-IN')}`);
      savePlan(o, stages, { history: pushHistory(o, by, `Payment stages changed: ${stages.map((x) => `${x.label} ₹${x.amount.toLocaleString('en-IN')}`).join(' · ')}`) });
    } else if (b.action === 'check') {
      await reconcile(o, true);
    } else if (b.action === 'refunded') {
      updateOrder(o, { payment_status: b.value ? 'refunded' : paymentStatusOf(o.payment_plan, o.payment_mode), history: pushHistory(o, by, b.value ? 'Marked as refunded' : 'Refund mark removed') });
    } else fail(400, 'Unknown action');

    o = getOrder(o.order_no);
    o.customer = customerOf(o.user_id);
    return o;
  });

  r.post('/api/admin/payments/test', async (ctx) => {
    requireAdmin(ctx);
    try {
      return await gateway.test();
    } catch (e) {
      fail(400, e.message);
    }
  });

  // ---------- admin ----------
  r.get('/api/admin/stats', (ctx) => {
    requireAdmin(ctx);
    const byStatus = Object.fromEntries(db.prepare('SELECT status, COUNT(*) n FROM orders GROUP BY status').all().map((x) => [x.status, x.n]));
    const t = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) total, COALESCE(SUM(amount_paid),0) paid FROM orders WHERE status != 'cancelled'").get();
    const today = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) total FROM orders WHERE status != 'cancelled' AND date(created_at) = date('now')").get();
    const customers = db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'customer'").get().n;
    const advancePending = db.prepare("SELECT COUNT(*) n FROM orders WHERE payment_status = 'advance_pending' AND status != 'cancelled'").get().n;
    const recent = db.prepare('SELECT o.*, u.name AS customer_name FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC LIMIT 8').all().map((o) => parseRow('orders', o));
    const pendingTemplates = db.prepare("SELECT COUNT(*) n FROM templates WHERE status = 'pending'").get().n;
    return { byStatus, orders: t.n, revenue: t.total, collected: t.paid, today, customers, advancePending, pendingTemplates, recent };
  });

  r.get('/api/admin/orders', (ctx) => {
    requireAdmin(ctx);
    let sql = 'SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o JOIN users u ON u.id = o.user_id WHERE 1=1';
    const args = [];
    if (ctx.query.get('status')) {
      sql += ' AND o.status = ?';
      args.push(ctx.query.get('status'));
    }
    if (ctx.query.get('q')) {
      sql += ' AND (o.order_no LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)';
      const q = `%${ctx.query.get('q')}%`;
      args.push(q, q, q, q);
    }
    sql += ' ORDER BY o.id DESC LIMIT 500';
    return db.prepare(sql).all(...args).map((o) => ({ ...parseRow('orders', o), customer_email: realEmail(o.customer_email) }));
  });

  r.get('/api/admin/orders/:no', async (ctx) => {
    requireAdmin(ctx);
    let o = getOrder(ctx.params.no);
    if (!o) fail(404, 'Order not found');
    if (await reconcile(o)) o = getOrder(o.order_no);
    o.customer = customerOf(o.user_id);
    return o;
  });

  r.put('/api/admin/orders/:no', async (ctx) => {
    const admin = requireAdmin(ctx);
    let o = getOrder(ctx.params.no);
    if (!o) fail(404, 'Order not found');
    const b = await readJson(ctx.req);
    const fields = {};
    let history = o.history || [];
    const log = (e) => (history = [...history, { at: now(), by: admin.name || 'admin', event: e }]);

    if (b.proof?.file_id) {
      const f = db.prepare("SELECT * FROM files WHERE id = ? AND kind = 'proof'").get(String(b.proof.file_id));
      if (!f) fail(400, 'Upload the proof file first');
      db.prepare('UPDATE files SET user_id = ? WHERE id = ?').run(o.user_id, f.id); // let the customer open it
      fields.proofs = [...(o.proofs || []), { file_id: f.id, name: f.original_name, note: str(b.proof.note, 1000), at: now() }];
      fields.status = 'proof_sent';
      log(`Proof v${fields.proofs.length} sent${b.proof.note ? `: ${str(b.proof.note, 200)}` : ''}`);
    }
    if (b.status && b.status !== o.status && !fields.status) {
      if (!ORDER_STATUSES.includes(b.status)) fail(400, 'Unknown status');
      fields.status = b.status;
      log(`Status → ${b.status}`);
    }
    if (b.tracking !== undefined && str(b.tracking, 300) !== o.tracking) {
      fields.tracking = str(b.tracking, 300);
      log(`Tracking: ${fields.tracking}`);
    }
    if (b.note) log(`Note: ${str(b.note, 1000)}`);
    fields.history = history;
    o = updateOrder(o, fields);
    o.customer = customerOf(o.user_id);
    return o;
  });

  r.get('/api/admin/products', (ctx) => {
    requireAdmin(ctx);
    return db.prepare('SELECT * FROM products ORDER BY sort, id').all().map((p) => parseRow('products', p));
  });

  /** Category (one) and professions (many) for a product. No professions = suitable for everyone. */
  function taxonomyFields(b) {
    const out = {};
    if (b.category_id !== undefined) {
      const cid = b.category_id ? Number(b.category_id) : null;
      if (cid && !db.prepare("SELECT id FROM taxonomy WHERE id = ? AND kind = 'category'").get(cid)) fail(400, 'Choose a valid category');
      out.category_id = cid;
    }
    if (b.profession_ids !== undefined) {
      const ids = [...new Set((Array.isArray(b.profession_ids) ? b.profession_ids : []).map(Number).filter(Boolean))];
      const ok = new Set(db.prepare("SELECT id FROM taxonomy WHERE kind = 'profession'").all().map((x) => x.id));
      out.profession_ids = JSON.stringify(ids.filter((i) => ok.has(i)));
    }
    return out;
  }

  function productFields(b) {
    const name = str(b.name, 150);
    if (!name) fail(400, 'Product name is required');
    const slabs = (Array.isArray(b.slabs) ? b.slabs : [])
      .map((s) => ({ min_qty: Math.floor(Number(s.min_qty)), price: round2(Number(s.price)) }))
      .filter((s) => s.min_qty >= 1 && s.price >= 0)
      .sort((a, c) => a.min_qty - c.min_qty);
    if (!slabs.length) fail(400, 'Add at least one quantity slab');
    const options = (Array.isArray(b.options) ? b.options : []).map((o) => {
      const label = str(o.label, 60);
      const choices = (o.choices || []).map((c) => ({ label: str(c.label, 80), price: round2(Number(c.price) || 0) })).filter((c) => c.label);
      if (!label || !choices.length) fail(400, 'Each option needs a name and at least one choice');
      return { key: slugify(o.key || label) || 'opt', label, choices };
    });
    return {
      name,
      slug: slugify(b.slug || name),
      category: str(b.category, 60) || 'Other',
      short: str(b.short, 300),
      description: str(b.description, 5000),
      images: JSON.stringify((b.images || []).map((x) => str(x, 300)).filter(Boolean)),
      weight_g: Math.max(0, Number(b.weight_g) || 0),
      options: JSON.stringify(options),
      slabs: JSON.stringify(slabs),
      uses_templates: b.uses_templates ? 1 : 0,
      allow_upload: b.allow_upload === false ? 0 : 1,
      active: b.active === false ? 0 : 1,
      featured: b.featured ? 1 : 0,
      sort: Math.floor(Number(b.sort) || 0),
      hsn: str(b.hsn, 10),
      ...taxonomyFields(b),
    };
  }

  r.post('/api/admin/products', async (ctx) => {
    requireAdmin(ctx);
    const f = productFields(await readJson(ctx.req));
    if (db.prepare('SELECT id FROM products WHERE slug = ?').get(f.slug)) fail(409, 'A product with this URL name already exists');
    const keys = Object.keys(f);
    const res = db.prepare(`INSERT INTO products (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(f));
    syncNames(db);
    return getProduct('id', res.lastInsertRowid);
  });

  r.put('/api/admin/products/:id', async (ctx) => {
    requireAdmin(ctx);
    const id = Number(ctx.params.id);
    if (!getProduct('id', id)) fail(404, 'Product not found');
    const f = productFields(await readJson(ctx.req));
    const clash = db.prepare('SELECT id FROM products WHERE slug = ? AND id != ?').get(f.slug, id);
    if (clash) fail(409, 'Another product already uses this URL name');
    const keys = Object.keys(f);
    db.prepare(`UPDATE products SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...Object.values(f), now(), id);
    syncNames(db);
    return getProduct('id', id);
  });

  r.del('/api/admin/products/:id', (ctx) => {
    requireAdmin(ctx);
    db.prepare('DELETE FROM products WHERE id = ?').run(Number(ctx.params.id));
    return { ok: true };
  });

  // ---------- templates (admins + designers) ----------
  const TEMPLATE_TAGS = ['popular', 'new'];
  const PHOTO_LABELS = ['Front', 'Back', 'Inside', 'Full spread', 'Mock-up', 'Other'];
  const defaultLabel = (i) => (i === 0 ? 'Front' : i === 1 ? 'Back' : 'Other');
  const getTemplate = (id) =>
    parseRow('templates', db.prepare(`SELECT t.*, p.name AS product_name, p.slug AS product_slug, u.name AS uploader_name
      FROM templates t JOIN products p ON p.id = t.product_id LEFT JOIN users u ON u.id = t.uploaded_by WHERE t.id = ?`).get(id));

  /** A template's profession (from the Professions list). Older clients may still send an industry name. */
  function templateProfession(b) {
    if (b.profession_id) {
      const n = db.prepare("SELECT id, name FROM taxonomy WHERE id = ? AND kind = 'profession'").get(Number(b.profession_id));
      if (!n) fail(400, 'Choose a valid profession');
      return { profession_id: n.id, industry: n.name };
    }
    if (b.profession_id === null || b.profession_id === '') return { profession_id: null, industry: '' };
    return { industry: str(b.industry, 80) };
  }

  function templateFields(b) {
    const product_id = Number(b.product_id);
    if (!getProduct('id', product_id)) fail(400, 'Choose a product for this template');
    const name = str(b.name, 150);
    if (!name) fail(400, 'Template name is required');
    const images = (Array.isArray(b.images) ? b.images : []).map((x) => str(x, 300)).filter(Boolean).slice(0, 12);
    const labels = images.map((_, i) => (PHOTO_LABELS.includes(b.image_labels?.[i]) ? b.image_labels[i] : defaultLabel(i)));
    return {
      product_id,
      name,
      ...templateProfession(b),
      images: JSON.stringify(images),
      image_labels: JSON.stringify(labels),
      tags: JSON.stringify((Array.isArray(b.tags) ? b.tags : []).filter((t) => TEMPLATE_TAGS.includes(t))),
      active: b.active === false ? 0 : 1,
    };
  }

  function insertTemplate(f, user, sort) {
    const row = { ...f, status: user.role === 'admin' ? 'approved' : 'pending', uploaded_by: user.id, sort };
    const keys = Object.keys(row);
    return db.prepare(`INSERT INTO templates (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(row)).lastInsertRowid;
  }
  const nextSort = () => (db.prepare('SELECT COALESCE(MAX(sort), 0) m FROM templates').get().m || 0) + 1;

  r.get('/api/admin/templates', (ctx) => {
    requireStaff(ctx);
    return db.prepare(`SELECT t.*, p.name AS product_name, p.slug AS product_slug, u.name AS uploader_name
      FROM templates t JOIN products p ON p.id = t.product_id LEFT JOIN users u ON u.id = t.uploaded_by
      ORDER BY t.sort, t.id`).all().map((t) => parseRow('templates', t));
  });

  r.post('/api/admin/templates', async (ctx) => {
    const user = requireStaff(ctx);
    const f = templateFields(await readJson(ctx.req));
    if (!JSON.parse(f.images).length) fail(400, 'Add at least one photo');
    return getTemplate(insertTemplate(f, user, nextSort()));
  });

  // Bulk upload: up to 50 templates in one go (each photo = one template)
  r.post('/api/admin/templates/bulk', async (ctx) => {
    const user = requireStaff(ctx);
    const b = await readJson(ctx.req);
    const items = Array.isArray(b.items) ? b.items : [];
    if (!items.length) fail(400, 'No templates to add');
    if (items.length > 50) fail(400, 'You can add up to 50 templates at a time');
    const fields = items.map((it, i) => {
      const f = templateFields({ ...b, ...it, product_id: b.product_id, profession_id: b.profession_id, industry: b.industry, tags: b.tags, active: b.active });
      if (!JSON.parse(f.images).length) fail(400, `Template ${i + 1} has no photo`);
      return f;
    });
    const ids = tx(db, () => {
      let sort = nextSort();
      return fields.map((f) => insertTemplate(f, user, sort++));
    });
    return { added: ids.length, status: user.role === 'admin' ? 'approved' : 'pending', templates: ids.map(getTemplate) };
  });

  // Set display order: ids in the order they should appear
  r.post('/api/admin/templates/reorder', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Boolean);
    if (!ids.length) fail(400, 'Nothing to reorder');
    // keep the reordered group in the slots it already occupies, so other products' templates stay put
    const slots = db.prepare(`SELECT sort FROM templates WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY sort, id`).all(...ids).map((x) => x.sort);
    const upd = db.prepare('UPDATE templates SET sort = ? WHERE id = ?');
    tx(db, () => ids.forEach((id, i) => upd.run(slots[i] ?? i, id)));
    // de-duplicate equal sort values
    const all = db.prepare('SELECT id FROM templates ORDER BY sort, id').all();
    tx(db, () => all.forEach((t, i) => upd.run(i + 1, t.id)));
    return { ok: true };
  });

  r.put('/api/admin/templates/:id', async (ctx) => {
    const user = requireStaff(ctx);
    const id = Number(ctx.params.id);
    const t = getTemplate(id);
    if (!t) fail(404, 'Template not found');
    const f = templateFields(await readJson(ctx.req));
    if (user.role !== 'admin') {
      if (t.uploaded_by !== user.id) fail(403, 'You can only edit templates you uploaded');
      if (t.status === 'approved') fail(403, 'This template is live. Ask an admin to change it.');
      Object.assign(f, { status: 'pending', review_note: '' }); // edited → back to the approval queue
    }
    const keys = Object.keys(f);
    db.prepare(`UPDATE templates SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(f), id);
    return getTemplate(id);
  });

  r.post('/api/admin/templates/:id/review', async (ctx) => {
    requireAdmin(ctx);
    const id = Number(ctx.params.id);
    if (!getTemplate(id)) fail(404, 'Template not found');
    const b = await readJson(ctx.req);
    if (b.action === 'approve') db.prepare("UPDATE templates SET status = 'approved', review_note = '' WHERE id = ?").run(id);
    else if (b.action === 'reject') {
      const note = str(b.note, 500);
      if (note.length < 3) fail(400, 'Tell the designer what to fix');
      db.prepare("UPDATE templates SET status = 'rejected', review_note = ? WHERE id = ?").run(note, id);
    } else fail(400, 'Unknown action');
    return getTemplate(id);
  });

  r.del('/api/admin/templates/:id', (ctx) => {
    const user = requireStaff(ctx);
    const t = getTemplate(Number(ctx.params.id));
    if (!t) return { ok: true };
    if (user.role !== 'admin' && (t.uploaded_by !== user.id || t.status === 'approved')) fail(403, 'Only admins can delete live templates');
    db.prepare('DELETE FROM templates WHERE id = ?').run(t.id);
    return { ok: true };
  });

  // Industry list (filter buttons). Renames also update existing templates.
  r.get('/api/admin/industries', (ctx) => {
    requireStaff(ctx);
    return getSettings(db).industries || [];
  });

  r.put('/api/admin/industries', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    const seen = new Set();
    const list = (Array.isArray(b.list) ? b.list : []).map((x) => str(x, 80)).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
    if (!list.length) fail(400, 'Keep at least one industry');
    const upd = db.prepare('UPDATE templates SET industry = ? WHERE industry = ?');
    tx(db, () => {
      for (const [from, to] of Object.entries(b.renames || {})) if (str(to, 80) && from !== to) upd.run(str(to, 80), from);
      saveSetting(db, 'industries', list);
    });
    return list;
  });

  // ---------- admin: categories & professions ----------
  r.get('/api/admin/taxonomy', (ctx) => {
    requireStaff(ctx);
    const all = nodes(false);
    const pc = {}; // usage counts
    for (const p of db.prepare('SELECT category_id, profession_ids FROM products').all()) {
      if (p.category_id) pc[p.category_id] = (pc[p.category_id] || 0) + 1;
      for (const id of JSON.parse(p.profession_ids || '[]')) pc[id] = (pc[id] || 0) + 1;
    }
    const tc = Object.fromEntries(db.prepare('SELECT profession_id id, COUNT(*) n FROM templates WHERE profession_id IS NOT NULL GROUP BY profession_id').all().map((x) => [x.id, x.n]));
    return all.map((n) => ({ ...n, products: pc[n.id] || 0, templates: tc[n.id] || 0 }));
  });

  function nodeFields(b, kind) {
    const name = str(b.name, 80);
    if (!name) fail(400, 'Enter a name');
    let parent_id = b.parent_id ? Number(b.parent_id) : null;
    if (parent_id) {
      const parent = db.prepare('SELECT * FROM taxonomy WHERE id = ?').get(parent_id);
      if (!parent || parent.kind !== kind) fail(400, 'Choose a valid parent');
      if (parent.parent_id) fail(400, 'Sub-categories can only be added under a main category');
    }
    return { name, parent_id, image: str(b.image, 300), active: b.active === false ? 0 : 1 };
  }

  r.post('/api/admin/taxonomy', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    const kind = b.kind === 'profession' ? 'profession' : 'category';
    const f = nodeFields(b, kind);
    const dup = db.prepare('SELECT id FROM taxonomy WHERE kind = ? AND parent_id IS ? AND lower(name) = lower(?)').get(kind, f.parent_id, f.name);
    if (dup) fail(409, `"${f.name}" already exists here`);
    const sort = (db.prepare('SELECT COALESCE(MAX(sort), 0) m FROM taxonomy').get().m || 0) + 1;
    const id = db.prepare('INSERT INTO taxonomy (kind, parent_id, name, image, active, sort) VALUES (?, ?, ?, ?, ?, ?)').run(kind, f.parent_id, f.name, f.image, f.active, sort).lastInsertRowid;
    return nodeOut(db.prepare('SELECT * FROM taxonomy WHERE id = ?').get(id));
  });

  r.put('/api/admin/taxonomy/:id', async (ctx) => {
    requireAdmin(ctx);
    const id = Number(ctx.params.id);
    const n = db.prepare('SELECT * FROM taxonomy WHERE id = ?').get(id);
    if (!n) fail(404, 'Not found');
    const f = nodeFields(await readJson(ctx.req), n.kind);
    if (f.parent_id === id) fail(400, 'An item cannot be inside itself');
    if (f.parent_id && db.prepare('SELECT id FROM taxonomy WHERE parent_id = ?').get(id)) fail(400, 'This item has sub-categories, so it must stay at the top level');
    db.prepare('UPDATE taxonomy SET name = ?, parent_id = ?, image = ?, active = ? WHERE id = ?').run(f.name, f.parent_id, f.image, f.active, id);
    syncNames(db);
    return nodeOut(db.prepare('SELECT * FROM taxonomy WHERE id = ?').get(id));
  });

  r.del('/api/admin/taxonomy/:id', (ctx) => {
    requireAdmin(ctx);
    const id = Number(ctx.params.id);
    if (db.prepare('SELECT id FROM taxonomy WHERE parent_id = ?').get(id)) fail(400, 'Delete or move its sub-categories first');
    tx(db, () => {
      db.prepare('UPDATE products SET category_id = NULL WHERE category_id = ?').run(id);
      const upd = db.prepare('UPDATE products SET profession_ids = ? WHERE id = ?');
      for (const p of db.prepare('SELECT id, profession_ids FROM products').all()) {
        const ids = JSON.parse(p.profession_ids || '[]');
        if (ids.includes(id)) upd.run(JSON.stringify(ids.filter((x) => x !== id)), p.id);
      }
      db.prepare('UPDATE templates SET profession_id = NULL WHERE profession_id = ?').run(id);
      db.prepare('DELETE FROM taxonomy WHERE id = ?').run(id);
    });
    return { ok: true };
  });

  r.post('/api/admin/taxonomy/reorder', async (ctx) => {
    requireAdmin(ctx);
    const ids = ((await readJson(ctx.req)).ids || []).map(Number).filter(Boolean);
    const upd = db.prepare('UPDATE taxonomy SET sort = ? WHERE id = ?');
    tx(db, () => ids.forEach((id, i) => upd.run(i + 1, id)));
    return { ok: true };
  });

  // ---------- backups ----------
  r.get('/api/admin/backup', (ctx) => {
    requireAdmin(ctx);
    return backup.status();
  });
  r.put('/api/admin/backup', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    try {
      backup.setFolder(b.folder);
    } catch (e) {
      fail(400, `Can't use that folder: ${e.message}`);
    }
    return backup.status();
  });
  r.post('/api/admin/backup/run', (ctx) => {
    requireAdmin(ctx);
    try {
      backup.run('manual');
    } catch (e) {
      fail(400, `Backup failed: ${e.message}`);
    }
    return backup.status();
  });

  // ---------- Android app verification (PWABuilder / Trusted Web Activity) ----------
  // ---------- Android app download ("Get the app" page) ----------
  const APK = () => path.join(dirs.app, 'yesprint.apk');
  function appInfo() {
    const m = getSettings(db).app_download || {};
    const ok = !!m.enabled && fs.existsSync(APK());
    return ok ? { available: true, version: m.version || '', notes: m.notes || '', size: m.size || 0, updated_at: m.uploaded_at || null, url: '/download/yesprint.apk' } : { available: false };
  }
  r.get('/api/app', () => appInfo());
  r.get('/api/admin/app', (ctx) => {
    requireAdmin(ctx);
    const m = getSettings(db).app_download || {};
    return { ...m, file_present: fs.existsSync(APK()) };
  });
  r.post('/api/admin/app', async (ctx) => {
    requireAdmin(ctx);
    const original = str(decodeURIComponent(ctx.req.headers['x-file-name'] || ''), 200);
    if (!original.toLowerCase().endsWith('.apk')) fail(400, 'Choose the .apk file (from the PWABuilder zip or Android Studio)');
    const buf = await readBody(ctx.req, 150 * 1024 * 1024);
    // an APK is a zip file that contains AndroidManifest.xml
    if (buf.length < 1000 || buf.readUInt32LE(0) !== 0x04034b50 || !buf.includes(Buffer.from('AndroidManifest.xml'))) {
      fail(400, 'This file is not a valid Android app (APK)');
    }
    const tmp = APK() + '.uploading';
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, APK());
    const old = getSettings(db).app_download || {};
    const meta = {
      ...old,
      enabled: true,
      original_name: original,
      size: buf.length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      uploaded_at: now(),
      version: str(ctx.query.get('version'), 30) || old.version || '',
    };
    saveSetting(db, 'app_download', meta);
    return { ...meta, file_present: true };
  });
  r.put('/api/admin/app', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    const old = getSettings(db).app_download || {};
    const meta = { ...old, version: str(b.version, 30), notes: str(b.notes, 500), enabled: !!b.enabled };
    saveSetting(db, 'app_download', meta);
    return { ...meta, file_present: fs.existsSync(APK()) };
  });
  r.del('/api/admin/app', (ctx) => {
    requireAdmin(ctx);
    fs.rmSync(APK(), { force: true });
    saveSetting(db, 'app_download', { enabled: false, downloads: (getSettings(db).app_download || {}).downloads || 0 });
    return { ok: true };
  });

  r.get('/api/admin/android', (ctx) => {
    requireAdmin(ctx);
    return { assetlinks: getSettings(db).android?.assetlinks || '' };
  });
  r.put('/api/admin/android', async (ctx) => {
    requireAdmin(ctx);
    const text = String((await readJson(ctx.req)).assetlinks || '').trim();
    if (text) {
      let v;
      try {
        v = JSON.parse(text);
      } catch {
        fail(400, 'That is not valid JSON. Paste the whole assetlinks.json content from PWABuilder.');
      }
      if (!Array.isArray(v) || !v.every((x) => x?.target?.package_name && Array.isArray(x?.target?.sha256_cert_fingerprints))) {
        fail(400, 'This does not look like an assetlinks.json file (expected a list with package_name and sha256_cert_fingerprints).');
      }
    }
    saveSetting(db, 'android', { assetlinks: text });
    return { assetlinks: text };
  });

  // ---------- team (admins + designers) ----------
  const teamOut = (u) => ({ id: u.id, name: u.name, email: realEmail(u.email), phone: u.phone, role: u.role, active: u.active !== 0, created_at: u.created_at });

  r.get('/api/admin/team', (ctx) => {
    requireAdmin(ctx);
    return db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM templates t WHERE t.uploaded_by = u.id) AS templates
      FROM users u WHERE u.role IN ('admin', 'designer') ORDER BY u.role, u.name`).all().map((u) => ({ ...teamOut(u), templates: u.templates }));
  });

  r.post('/api/admin/team', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    const role = b.role === 'admin' ? 'admin' : 'designer';
    const email = str(b.email, 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email');
    const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (existing) {
      // already has an account (e.g. a customer login) → make them a team member
      db.prepare('UPDATE users SET role = ?, active = 1 WHERE id = ?').run(role, existing.id);
      return { ...teamOut(db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id)), note: 'This email already had an account. It now has team access with its existing password.' };
    }
    const name = str(b.name, 100);
    if (name.length < 2) fail(400, 'Enter a name');
    if (String(b.password || '').length < 8) fail(400, 'Password must be at least 8 characters');
    const res = db.prepare('INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)').run(name, email, str(b.phone, 20), hashPassword(String(b.password)), role);
    return teamOut(db.prepare('SELECT * FROM users WHERE id = ?').get(res.lastInsertRowid));
  });

  r.put('/api/admin/team/:id', async (ctx) => {
    const me = requireAdmin(ctx);
    const id = Number(ctx.params.id);
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!u) fail(404, 'User not found');
    const b = await readJson(ctx.req);
    const role = ['admin', 'designer', 'customer'].includes(b.role) ? b.role : u.role;
    const active = b.active === undefined ? u.active : b.active ? 1 : 0;
    if (id === me.id && (role !== 'admin' || !active)) fail(400, "You can't remove your own admin access");
    if (u.role === 'admin' && (role !== 'admin' || !active)) {
      const admins = db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1 AND id != ?").get(id).n;
      if (!admins) fail(400, 'Keep at least one active admin');
    }
    db.prepare('UPDATE users SET role = ?, active = ? WHERE id = ?').run(role, active, id);
    if (b.new_password) {
      if (String(b.new_password).length < 8) fail(400, 'Password must be at least 8 characters');
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(String(b.new_password)), id);
    }
    return teamOut(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
  });

  r.get('/api/admin/customers', (ctx) => {
    requireAdmin(ctx);
    return db.prepare(`SELECT u.id, u.name, u.email, u.phone, u.role, u.created_at,
        COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total END), 0) AS spent
      FROM users u LEFT JOIN orders o ON o.user_id = u.id GROUP BY u.id ORDER BY u.id DESC`).all().map((c) => ({ ...c, email: realEmail(c.email) }));
  });

  r.get('/api/admin/reviews', (ctx) => {
    requireAdmin(ctx);
    return db.prepare(`SELECT rv.*, p.name AS product_name, p.slug AS product_slug, o.order_no, u.email AS user_email
      FROM reviews rv LEFT JOIN products p ON p.id = rv.product_id LEFT JOIN orders o ON o.id = rv.order_id
      LEFT JOIN users u ON u.id = rv.user_id ORDER BY rv.id DESC LIMIT 500`).all().map((x) => ({ ...x, user_email: realEmail(x.user_email) }));
  });
  r.put('/api/admin/reviews/:id', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    db.prepare('UPDATE reviews SET hidden = ? WHERE id = ?').run(b.hidden ? 1 : 0, Number(ctx.params.id));
    return { ok: true };
  });
  r.del('/api/admin/reviews/:id', (ctx) => {
    requireAdmin(ctx);
    db.prepare('DELETE FROM reviews WHERE id = ?').run(Number(ctx.params.id));
    return { ok: true };
  });

  const ROW_KEYS = ['design_feed', 'bestsellers', 'professions', 'recent', 'categories', 'new_designs'];
  const cleanLink = (v) => {
    const l = str(v, 300);
    return /^\/[^/]/.test(l) || l === '/' || /^https?:\/\//.test(l) ? l : '';
  };
  function cleanHomepage(v) {
    const banners = (Array.isArray(v.banners) ? v.banners : []).slice(0, 10).map((x) => ({
      image: str(x?.image, 300), mobile_image: str(x?.mobile_image, 300), title: str(x?.title, 120), link: cleanLink(x?.link), active: x?.active !== false,
    })).filter((x) => x.image);
    const seen = new Set();
    const rows = (Array.isArray(v.rows) ? v.rows : []).filter((x) => ROW_KEYS.includes(x?.key) && !seen.has(x.key) && seen.add(x.key))
      .map((x) => ({ key: x.key, title: str(x.title, 80), active: x.active !== false }));
    for (const k of ROW_KEYS) {
      if (seen.has(k)) continue;
      if (k === 'design_feed') rows.unshift({ key: k, title: 'Designs for you', active: true }); // added in a later version: on, at the top
      else rows.push({ key: k, title: '', active: false });
    }
    const ids = (a) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter(Boolean))].slice(0, 40);
    return { show_choice_buttons: !!v.show_choice_buttons, banners, rows, bestseller_ids: ids(v.bestseller_ids), hidden_categories: ids(v.hidden_categories) };
  }

  // secrets are never sent to the browser — only whether they are set
  const mask = (v) => (v ? `••••${String(v).slice(-4)}` : '');
  const settingsOut = () => {
    const out = getSettings(db);
    const g = out.gateway || {};
    out.gateway = { enabled: !!g.enabled, razorpay_key_id: g.razorpay_key_id || '', razorpay_key_secret: mask(g.razorpay_key_secret), razorpay_webhook_secret: mask(g.razorpay_webhook_secret), status: gateway.adminStatus() };
    return out;
  };
  r.get('/api/admin/settings', (ctx) => {
    requireAdmin(ctx);
    return settingsOut();
  });

  r.put('/api/admin/settings', async (ctx) => {
    requireAdmin(ctx);
    const b = await readJson(ctx.req);
    const allowed = ['business', 'payment', 'tax', 'design', 'shipping', 'homepage', 'gateway'];
    for (let [k, v] of Object.entries(b)) {
      if (!allowed.includes(k) || typeof v !== 'object' || v === null) fail(400, `Unknown setting ${k}`);
      if (k === 'payment' && (!(Number(v.cod_limit) >= 0) || !(Number(v.advance_percent) >= 0 && Number(v.advance_percent) <= 100))) fail(400, 'Check the COD limit and advance %');
      if (k === 'shipping' && (!Array.isArray(v.zones) || !v.zones.length)) fail(400, 'Keep at least one shipping zone');
      if (k === 'homepage') v = cleanHomepage(v);
      if (k === 'payment' && Array.isArray(v.stages) && v.stages.length) {
        if (v.stages.length > 6) fail(400, 'Use up to 6 payment stages');
        v.stages = v.stages.map((x) => ({ label: str(x.label, 60) || 'Payment', percent: Number(x.percent), due: DUE_LABEL[x.due] ? x.due : 'manual' }));
        if (v.stages.some((x) => !(x.percent > 0))) fail(400, 'Every payment stage needs a % above 0');
        const sum = Math.round(v.stages.reduce((t, x) => t + x.percent, 0) * 100) / 100;
        if (sum !== 100) fail(400, `Payment stages must add up to 100% (now ${sum}%)`);
      }
      if (k === 'gateway') {
        const old = getSettings(db).gateway || {};
        const keep = (nv, ov) => (typeof nv === 'string' && nv.trim() && !nv.startsWith('••••') ? nv.trim() : ov || '');
        const key = str(v.razorpay_key_id, 60);
        if (key && !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(key)) fail(400, 'The Key ID looks wrong — it starts with rzp_test_ or rzp_live_');
        v = {
          enabled: !!v.enabled,
          razorpay_key_id: key,
          razorpay_key_secret: v.razorpay_key_secret === '' && !key ? '' : keep(v.razorpay_key_secret, old.razorpay_key_secret),
          razorpay_webhook_secret: keep(v.razorpay_webhook_secret, old.razorpay_webhook_secret),
        };
        if (v.enabled && (!v.razorpay_key_id || !v.razorpay_key_secret)) fail(400, 'Enter the Razorpay Key ID and Key Secret before switching online payments on');
      }
      saveSetting(db, k, v);
    }
    return settingsOut();
  });

  return r;
}
