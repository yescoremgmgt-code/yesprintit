// Matching logic for "Shop by product category" and "Shop by profession".
//
// A product matches a category if it sits in that category or one of its sub-categories.
// A product matches a profession if it has no professions (= for everyone), or if one of its
// professions is that profession, a sub-profession of it, or its parent
// (a product for "Medical" suits "Dental", and a "Dental" product shows under "Medical").
// A template uses its own profession; if it has none, its product's professions apply.

export function makeIndex(nodes) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const children = {};
  for (const n of nodes) if (n.parent_id && byId[n.parent_id]) (children[n.parent_id] ||= []).push(n);
  const tops = nodes.filter((n) => !n.parent_id || !byId[n.parent_id]);
  const down = (id) => new Set([id, ...(children[id] || []).map((c) => c.id)]);
  const up = (id) => {
    const s = new Set();
    let n = byId[id];
    while (n) {
      s.add(n.id);
      n = n.parent_id ? byId[n.parent_id] : null;
    }
    return s;
  };
  return { byId, children: (id) => children[id] || [], tops, down, up };
}

export function createMatcher(catalog) {
  const C = makeIndex(catalog.categories);
  const P = makeIndex(catalog.professions);
  const productById = Object.fromEntries(catalog.products.map((p) => [p.id, p]));

  const inCategory = (p, catId) => !catId || C.down(catId).has(p.category_id);
  const profOk = (ids, profId) => {
    if (!profId || !ids?.length) return true;
    const near = new Set([...P.down(profId), ...P.up(profId)]);
    return ids.some((i) => near.has(i));
  };

  function results(catId, profId) {
    const products = catalog.products.filter((p) => inCategory(p, catId) && profOk(p.profession_ids, profId));
    const templates = catalog.templates.filter((t) => {
      const p = productById[t.product_id];
      if (!p || !inCategory(p, catId)) return false;
      return t.profession_id ? profOk([t.profession_id], profId) : profOk(p.profession_ids, profId);
    });
    return { products, templates };
  }
  const count = (catId, profId) => {
    const r = results(catId, profId);
    return { products: r.products.length, templates: r.templates.length, total: r.products.length + r.templates.length };
  };
  return { C, P, results, count };
}

const CAT_ICONS = [
  [/file|folder/i, 'folder'], [/brochure|catalog|diar|book|notebook/i, 'book'], [/letter|head/i, 'file'], [/calendar/i, 'calendar'],
  [/pamphlet|flyer|poster/i, 'layers'], [/visit|business card|card/i, 'card'], [/certific/i, 'award'], [/envelope/i, 'mail'],
  [/sticker|label/i, 'tag'], [/bag|pack|box/i, 'bag'], [/prescription|pad/i, 'steth'],
];
const PROF_ICONS = [
  [/medic|doctor|dental|ortho|clinic|hospital|skin|gyn|physio|diagnos|ayur|pedia|eye|ent|maternity/i, 'steth'],
  [/educat|school|college|coach|teach/i, 'cap'], [/advocat|law|legal/i, 'scale'], [/^ca\b|chartered|account|tax/i, 'receipt'],
  [/corporate|office|business/i, 'box'], [/hotel|restaurant|food/i, 'fork'],
];
export const iconFor = (kind, name) => ((kind === 'profession' ? PROF_ICONS : CAT_ICONS).find(([re]) => re.test(name)) || [0, kind === 'profession' ? 'user' : 'printer'])[1];
