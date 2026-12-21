import { useEffect, useRef, useState } from 'react';
import { api, assetUrl } from '../lib/api.js';
import { useRouter } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { PageHero } from '../components/Layout.jsx';
import { ProductCard, TemplateCard, TemplatePhotos } from '../components/ProductCard.jsx';
import { Icon, Spinner, Modal, Thumb } from '../components/ui.jsx';
import { Link } from '../lib/router.jsx';

export function Products() {
  const { query, navigate } = useRouter();
  const { config, user, requireAccount, addSearch } = useStore();
  const [items, setItems] = useState(null);
  const [q, setQ] = useState(query.get('q') || '');
  const category = query.get('category') || '';
  const inputRef = useRef();

  useEffect(() => {
    if (query.get('focus')) inputRef.current?.focus();
  }, []);
  // a new search from the header while already on this page
  useEffect(() => {
    setQ(query.get('q') || '');
  }, [query.get('q')]);

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (category) p.set('category', category);
      if (q) p.set('q', q);
      api(`/api/products?${p}`).then(setItems).catch(() => setItems([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, category]);

  const setCat = (c) => navigate(c ? `/products?category=${encodeURIComponent(c)}` : '/products', { replace: true });

  return (
    <>
      <PageHero crumbs="Products" title="Our Products" text="Quality printing for doctors, CAs, advocates, schools and businesses — with live pricing, template or own-design ordering and PAN-India delivery." />
      <div className="container" style={{ padding: '28px 24px 80px' }}>
        <div className="row" style={{ marginBottom: 26 }}>
          <div className="search" style={{ flex: '1 1 320px' }}>
            <Icon name="search" size={18} />
            <input ref={inputRef} className="input" placeholder="Search products…" value={q}
              onFocus={(e) => { if (!user) { e.target.blur(); requireAccount('search'); } }}
              onChange={(e) => user && setQ(e.target.value)}
              onBlur={() => user && q.trim() && addSearch(q)} />
          </div>
          <div className="chips">
            <button className={`chip ${!category ? 'active' : ''}`} onClick={() => setCat('')}>All</button>
            {(config?.categories || []).map((c) => (
              <button key={c} className={`chip ${category === c ? 'active' : ''}`} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>
        </div>
        {!items ? <Spinner /> : items.length === 0 ? (
          <div className="empty">No products found. <button className="link-btn" onClick={() => { setQ(''); setCat(''); }}>Clear filters</button></div>
        ) : (
          <div className="grid g4">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
        )}
      </div>
    </>
  );
}

export function Templates() {
  const { query, navigate } = useRouter();
  const { config, user, requireAccount, addSearch } = useStore();
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [preview, setPreview] = useState(null);
  const industry = query.get('industry') || '';

  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (industry) p.set('industry', industry);
      if (q) p.set('q', q);
      api(`/api/templates?${p}`).then(setItems).catch(() => setItems([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, industry]);

  const setInd = (i) => navigate(i ? `/templates?industry=${encodeURIComponent(i)}` : '/templates', { replace: true });

  return (
    <>
      <PageHero crumbs="Templates" title="File Cover Template Studio" text="Pick a professionally designed template, add your name, clinic or firm details, choose pocket, spine and clip — we send you a proof before printing." />
      <div className="container" style={{ padding: '28px 24px 80px' }}>
        <div className="search" style={{ marginBottom: 16 }}>
          <Icon name="search" size={18} />
          <input className="input" placeholder="Search templates…" value={q}
            onFocus={(e) => { if (!user) { e.target.blur(); requireAccount('search'); } }}
            onChange={(e) => user && setQ(e.target.value)}
            onBlur={() => user && q.trim() && addSearch(q)} />
        </div>
        <div className="chips" style={{ marginBottom: 28 }}>
          <button className={`chip ${!industry ? 'active' : ''}`} onClick={() => setInd('')}>All</button>
          {(config?.industries || []).map((i) => (
            <button key={i} className={`chip ${industry === i ? 'active' : ''}`} onClick={() => setInd(i)}>{i}</button>
          ))}
        </div>
        {!items ? <Spinner /> : items.length === 0 ? <div className="empty">No templates found.</div> : (
          <div className="grid g3">{items.map((t) => <TemplateCard key={t.id} t={t} light onPreview={setPreview} />)}</div>
        )}
      </div>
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
    </>
  );
}
