// Shop by Product Category  ⇄  Shop by Profession
// URL: /shop?first=category|profession&cat=<id>&cf=1&prof=<id>&pf=1
//   cat / prof = chosen item (main or sub), cf / pf = 1 when that choice is final.
import { useEffect, useMemo, useState } from 'react';
import { api, assetUrl } from '../lib/api.js';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, Modal } from '../components/ui.jsx';
import { ProductCard, TemplateCard, TemplatePhotos } from '../components/ProductCard.jsx';
import { createMatcher, iconFor } from '../lib/catalog.js';
import { waLink } from '../lib/format.js';

let cache = null; // keep the catalog for the session (refreshed every visit to the first step)

export function useCatalog(refresh) {
  const [catalog, setCatalog] = useState(cache);
  useEffect(() => {
    if (cache && !refresh) return;
    api('/api/catalog').then((c) => {
      cache = c;
      setCatalog(c);
    }).catch(() => setCatalog({ categories: [], professions: [], products: [], templates: [] }));
  }, [refresh]);
  return catalog;
}

export function Tile({ node, kind, sub, onClick, all }) {
  return (
    <button className={`shop-tile ${all ? 'shop-tile-all' : ''}`} onClick={onClick}>
      <span className={`shop-tile-img ${node.image ? 'has-photo' : 'is-icon'}`}>
        {node.image ? <img src={assetUrl(node.image)} alt="" loading="lazy" /> : <Icon name={all ? 'grid' : iconFor(kind, node.name)} size={30} stroke={1.7} />}
      </span>
      <span className="shop-tile-name">{node.name}</span>
      {sub && <span className="shop-tile-sub">{sub}</span>}
    </button>
  );
}

const describe = (c) => [c.templates ? `${c.templates} design${c.templates === 1 ? '' : 's'}` : '', c.products ? `${c.products} product${c.products === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');

export default function Shop() {
  const { query, navigate } = useRouter();
  const { config } = useStore();
  const first = query.get('first') === 'profession' ? 'profession' : 'category';
  const second = first === 'category' ? 'profession' : 'category';
  const catalog = useCatalog(!query.get('cat') && !query.get('prof'));
  const m = useMemo(() => (catalog ? createMatcher(catalog) : null), [catalog]);
  const [showAll, setShowAll] = useState(false);
  const [preview, setPreview] = useState(null);

  if (!catalog || !m) return <Spinner />;

  const sel = {
    category: { id: Number(query.get('cat')) || null, final: query.get('cf') === '1' },
    profession: { id: Number(query.get('prof')) || null, final: query.get('pf') === '1' },
  };
  const idx = { category: m.C, profession: m.P };
  const keyOf = { category: ['cat', 'cf'], profession: ['prof', 'pf'] };
  const countFor = (dim, id) => (dim === 'category' ? m.count(id, sel.profession.id) : m.count(sel.category.id, id));

  // a dimension is "done" when final, or when its chosen item has no sub-items with results
  const visibleChildren = (dim, id) => idx[dim].children(id).filter((c) => countFor(dim, c.id).total > 0);
  const isDone = (dim) => sel[dim].final || (sel[dim].id && visibleChildren(dim, sel[dim].id).length === 0);

  const go = (patch) => {
    const q = new URLSearchParams(window.location.search);
    q.set('first', first);
    for (const [k, v] of Object.entries(patch)) (v === null || v === undefined ? q.delete(k) : q.set(k, String(v)));
    setShowAll(false);
    navigate('/shop?' + q.toString());
  };
  const choose = (dim, node) => {
    const [k, f] = keyOf[dim];
    const hasKids = visibleChildren(dim, node.id).length > 0;
    go({ [k]: node.id, [f]: hasKids ? null : 1 });
  };
  const finalize = (dim, id) => {
    const [k, f] = keyOf[dim];
    go({ [k]: id ?? null, [f]: 1 });
  };
  const clear = (dim) => {
    const [k, f] = keyOf[dim];
    go({ [k]: null, [f]: null });
  };

  const name = (dim, id) => idx[dim].byId[id]?.name;
  const path = (dim) => {
    const id = sel[dim].id;
    if (!id) return null;
    const n = idx[dim].byId[id];
    const parent = n?.parent_id ? idx[dim].byId[n.parent_id] : null;
    return parent ? `${parent.name} › ${n.name}` : n?.name;
  };

  // ----- which screen? -----
  const step = !isDone(first) ? first : !isDone(second) ? second : null;
  const isSecond = step === second;

  // Summary chips
  const chips = (
    <div className="shop-chips">
      {['category', 'profession'].map((dim) => sel[dim].id || sel[dim].final ? (
        <span key={dim} className="shop-chip">
          <small>{dim === 'category' ? 'Product' : 'For'}</small> {path(dim) || 'All'}
          <button onClick={() => clear(dim)} aria-label="Change"><Icon name="x" size={13} /></button>
        </span>
      ) : null)}
      <Link to="/" className="small" style={{ marginLeft: 'auto' }}>Start over</Link>
    </div>
  );

  if (step) {
    const dim = step;
    const parentId = sel[dim].id;
    const parent = parentId ? idx[dim].byId[parentId] : null;
    const items = (parent ? visibleChildren(dim, parentId) : idx[dim].tops.filter((n) => countFor(dim, n.id).total > 0));
    const otherName = path(dim === 'category' ? 'profession' : 'category');
    const title = parent
      ? dim === 'category' ? `Which type of ${parent.name}?` : `Choose a speciality in ${parent.name}`
      : dim === 'category'
        ? otherName ? `What do you need for ${otherName}?` : 'Shop by product category'
        : otherName ? `${otherName} — who is it for?` : 'Shop by profession';
    const hint = parent ? 'Pick one, or see everything' : isSecond ? 'Pick one to narrow it down, or skip to see everything' : dim === 'category' ? 'What would you like to print?' : 'We have designs and products made for your profession';

    return (
      <div className="container shop">
        {chips}
        <h1 className="shop-title">{title}</h1>
        <p className="muted" style={{ marginTop: 0 }}>{hint}</p>
        <div className="shop-grid">
          {parent && <Tile all node={{ name: `All ${parent.name}` }} kind={dim} sub={describe(countFor(dim, parent.id))} onClick={() => finalize(dim, parent.id)} />}
          {items.map((n) => (
            <Tile key={n.id} node={n} kind={dim} sub={describe(countFor(dim, n.id))} onClick={() => choose(dim, n)} />
          ))}
        </div>
        {!parent && isSecond && (
          <div className="center" style={{ marginTop: 22 }}>
            <button className="btn btn-outline" onClick={() => finalize(dim, null)}>Skip — show everything</button>
          </div>
        )}
        {!items.length && !parent && <div className="empty">Nothing here yet. <Link to="/products">See all products</Link></div>}
      </div>
    );
  }

  // ----- results -----
  const { products, templates } = m.results(sel.category.id, sel.profession.id);
  const cName = path('category');
  const pName = path('profession');
  const title = cName && pName ? `${name('category', sel.category.id)} for ${name('profession', sel.profession.id)}` : cName ? name('category', sel.category.id) : pName ? `For ${name('profession', sel.profession.id)}` : 'All products';
  const shownT = showAll ? templates : templates.slice(0, 24);

  return (
    <div className="container shop">
      {chips}
      <h1 className="shop-title">{title}</h1>
      {!products.length && !templates.length ? (
        <div className="card empty">
          <p>Nothing matches this yet — but we can still print it for you.</p>
          <a className="btn btn-wa" href={waLink(config?.business?.whatsapp, `Hi YES Print, I need ${title}.`)} target="_blank" rel="noreferrer"><Icon name="chat" size={18} /> Ask on WhatsApp</a>
        </div>
      ) : (
        <>
          {templates.length > 0 && (
            <section style={{ marginBottom: 34 }}>
              <div className="row" style={{ marginBottom: 14 }}>
                <h2 className="shop-sub">Ready designs <span className="muted">({templates.length})</span></h2>
              </div>
              <div className="grid g3">{shownT.map((t) => <TemplateCard key={t.id} t={t} light onPreview={setPreview} />)}</div>
              {templates.length > shownT.length && (
                <div className="center" style={{ marginTop: 18 }}><button className="btn btn-outline" onClick={() => setShowAll(true)}>Show all {templates.length} designs</button></div>
              )}
            </section>
          )}
          {products.length > 0 && (
            <section>
              <h2 className="shop-sub">{templates.length ? 'Products' : 'Choose a product'} <span className="muted">({products.length})</span></h2>
              <div className="grid g4">{products.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            </section>
          )}
        </>
      )}
      {preview && (
        <Modal onClose={() => setPreview(null)}>
          <TemplatePhotos key={preview.id} t={preview} style={{ aspectRatio: '16/10' }} />
          <div className="card-pad row">
            <div>
              <div className="small muted">{preview.industry} · {preview.product_name}</div>
              <h3 style={{ margin: 0 }}>{preview.name}</h3>
            </div>
            <div className="spacer" />
            <Link to={`/products/${preview.product_slug}?template=${preview.id}`} className="btn btn-primary">Use this design →</Link>
          </div>
        </Modal>
      )}
    </div>
  );
}
