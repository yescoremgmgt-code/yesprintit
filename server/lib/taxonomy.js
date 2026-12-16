// Product categories and professions — two lists managed in Admin → Categories.
// Each item can have sub-items (one level below). Products get a category + professions;
// templates get a profession. Customers shop by either list first.

const DEFAULT_CATEGORIES = ['File Covers', 'Brochures', 'Letter Heads', 'Calendars', 'Diaries'];
const DEFAULT_PROFESSIONS = ['Medical', 'Education', 'Advocate', 'CA'];

// Existing products → their category (top level). Products not listed keep a category named after their old group.
const PRODUCT_CATEGORY = {
  'doctor-file-covers': 'File Covers', 'ca-file-covers': 'File Covers', 'advocate-file-covers': 'File Covers',
  'school-file-covers': 'File Covers', 'office-file-covers': 'File Covers',
  brochures: 'Brochures', letterheads: 'Letter Heads', calendars: 'Calendars', 'notebooks-diaries': 'Diaries',
  pamphlets: 'Pamphlets', 'business-cards': 'Visiting Cards', 'prescription-pads': 'Prescription Pads',
  certificates: 'Certificates', envelopes: 'Envelopes', catalogues: 'Catalogues',
  'stickers-labels': 'Stickers & Labels', 'paper-bags': 'Paper Bags',
};
// Existing products → professions (empty = suitable for every profession)
const PRODUCT_PROFESSIONS = {
  'doctor-file-covers': ['Medical'], 'prescription-pads': ['Medical'], 'ca-file-covers': ['CA'],
  'advocate-file-covers': ['Advocate'], 'school-file-covers': ['Education'], certificates: ['Education'],
  'office-file-covers': ['Corporate'],
};
// Existing template industries → profession (top level). Medical specialities become sub-professions of Medical.
const INDUSTRY_TOP = { CA: 'CA', Advocate: 'Advocate', School: 'Education', Corporate: 'Corporate' };

export const TAXONOMY_SCHEMA = `
CREATE TABLE IF NOT EXISTS taxonomy (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,              -- category | profession
  parent_id INTEGER,               -- null = top level
  name TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_taxonomy_kind ON taxonomy(kind, parent_id);
`;

/** Keep the old text fields (products.category, templates.industry) in step with the lists. */
export function syncNames(db) {
  const nodes = db.prepare('SELECT id, parent_id, name FROM taxonomy').all();
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const top = (id) => {
    let n = byId[id];
    while (n && n.parent_id && byId[n.parent_id]) n = byId[n.parent_id];
    return n;
  };
  const updP = db.prepare('UPDATE products SET category = ? WHERE id = ?');
  for (const p of db.prepare('SELECT id, category_id FROM products WHERE category_id IS NOT NULL').all()) {
    const t = top(p.category_id);
    if (t) updP.run(t.name, p.id);
  }
  const updT = db.prepare('UPDATE templates SET industry = ? WHERE id = ?');
  for (const t of db.prepare('SELECT id, profession_id FROM templates WHERE profession_id IS NOT NULL').all()) {
    if (byId[t.profession_id]) updT.run(byId[t.profession_id].name, t.id);
  }
}

/** One-time upgrade: create the lists and tag existing products and templates. */
export function migrateTaxonomy(db) {
  const done = db.prepare("SELECT value FROM settings WHERE key = 'taxonomy_v1'").get();
  if (done) return;
  db.exec('BEGIN');
  try {
    let sort = 0;
    const ins = db.prepare('INSERT INTO taxonomy (kind, parent_id, name, sort) VALUES (?, ?, ?, ?)');
    const find = db.prepare('SELECT id FROM taxonomy WHERE kind = ? AND name = ? AND parent_id IS ?');
    const ensure = (kind, name, parentId = null) => find.get(kind, name, parentId)?.id ?? Number(ins.run(kind, parentId, name, sort++).lastInsertRowid);

    // Calendars product (simple, sample prices)
    if (!db.prepare("SELECT id FROM products WHERE slug = 'calendars'").get()) {
      const s = (db.prepare('SELECT COALESCE(MAX(sort), 0) m FROM products').get().m || 0) + 1;
      db.prepare(`INSERT INTO products (slug, name, category, short, description, weight_g, options, slabs, uses_templates, featured, sort, hsn)
        VALUES ('calendars', 'Calendars', 'Calendars', 'Branded calendars for clinics, offices and businesses.',
        'Custom printed calendars with your brand, photos and contact details — a year-long reminder for your clients. Upload your design and we print and deliver across India.',
        250, '[]', ?, 0, 0, ?, '4910')`).run(JSON.stringify([
        { min_qty: 50, price: 120 }, { min_qty: 100, price: 95 }, { min_qty: 250, price: 80 }, { min_qty: 500, price: 70 },
      ]), s);
    }

    // Product categories: the five you chose first, then one for every other existing product type
    DEFAULT_CATEGORIES.forEach((n) => ensure('category', n));
    const setCat = db.prepare('UPDATE products SET category_id = ? WHERE id = ?');
    for (const p of db.prepare('SELECT id, slug, category FROM products ORDER BY sort, id').all()) {
      setCat.run(ensure('category', PRODUCT_CATEGORY[p.slug] || p.category || 'Other'), p.id);
    }

    // Professions
    DEFAULT_PROFESSIONS.forEach((n) => ensure('profession', n));
    const medical = ensure('profession', 'Medical');
    const setProf = db.prepare('UPDATE products SET profession_ids = ? WHERE id = ?');
    for (const p of db.prepare('SELECT id, slug FROM products').all()) {
      const names = PRODUCT_PROFESSIONS[p.slug];
      if (names) setProf.run(JSON.stringify(names.map((n) => ensure('profession', n))), p.id);
    }

    // Templates: industry → profession (medical specialities as sub-professions of Medical)
    const setTpl = db.prepare('UPDATE templates SET profession_id = ? WHERE id = ?');
    for (const t of db.prepare("SELECT t.id, t.industry, p.slug FROM templates t JOIN products p ON p.id = t.product_id WHERE t.industry != ''").all()) {
      const top = INDUSTRY_TOP[t.industry];
      let id;
      if (top) id = ensure('profession', top);
      else if (DEFAULT_PROFESSIONS.includes(t.industry)) id = ensure('profession', t.industry);
      else if (t.slug === 'doctor-file-covers' || t.slug === 'prescription-pads') id = ensure('profession', t.industry, medical);
      else id = ensure('profession', t.industry);
      setTpl.run(id, t.id);
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('taxonomy_v1', '\"done\"')").run();
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  syncNames(db);
}
