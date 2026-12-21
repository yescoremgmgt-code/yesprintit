// Search box in the header: suggests products, designs, categories and professions as you type.
import { useMemo, useRef, useState } from 'react';
import { useRouter } from '../lib/router.jsx';
import { Icon } from './ui.jsx';
import { useCatalog } from '../pages/Shop.jsx';
import { iconFor } from '../lib/catalog.js';
import { useStore } from '../lib/store.jsx';

const norm = (s) => String(s || '').toLowerCase();

export function HeaderSearch({ className = '' }) {
  const { navigate, query, path } = useRouter();
  const [q, setQ] = useState(path === '/products' ? query.get('q') || '' : '');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const catalog = useCatalog(false);
  const { user, requireAccount, searches, addSearch, clearSearches } = useStore();
  const box = useRef(null);

  const items = useMemo(() => {
    const t = norm(q).trim();
    if (!t || !catalog) return [];
    const words = t.split(/\s+/);
    const hit = (...f) => {
      const s = norm(f.join(' '));
      return words.every((w) => s.includes(w));
    };
    const out = [];
    for (const p of catalog.products) if (hit(p.name, p.short, p.category)) out.push({ kind: 'Product', icon: iconFor('category', p.category + ' ' + p.name), label: p.name, to: `/products/${p.slug}` });
    for (const n of catalog.categories) if (hit(n.name)) out.push({ kind: 'Category', icon: iconFor('category', n.name), label: n.name, to: `/shop?first=category&cat=${n.id}` });
    for (const n of catalog.professions) if (hit(n.name)) out.push({ kind: 'Profession', icon: iconFor('profession', n.name), label: n.name, to: `/shop?first=profession&prof=${n.id}` });
    const tpl = catalog.templates.filter((x) => hit(x.name, x.industry, x.product_name)).slice(0, 4);
    for (const x of tpl) out.push({ kind: 'Design', icon: 'image', label: `${x.name}`, sub: x.industry, to: `/products/${x.product_slug}?template=${x.id}` });
    return out.slice(0, 9);
  }, [q, catalog]);

  const go = (to, text) => {
    if (text) addSearch(text);
    setOpen(false);
    setHi(-1);
    box.current?.querySelector('input')?.blur();
    navigate(to);
  };
  const submit = (e) => {
    e.preventDefault();
    if (!user) return requireAccount('search');
    if (hi >= 0 && items[hi]) return go(items[hi].to, q.trim());
    go(q.trim() ? `/products?q=${encodeURIComponent(q.trim())}` : '/products', q.trim());
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(items.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(-1, h - 1)); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <form className={`hsearch ${className}`} onSubmit={submit} ref={box} role="search"
      onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) setTimeout(() => setOpen(false), 120); }}>
      <Icon name="search" size={18} className="hsearch-icon" />
      <input
        type="search" value={q} placeholder="Search file covers, visiting cards, designs…" aria-label="Search products"
        onChange={(e) => { if (!user) { e.target.blur(); return requireAccount('search'); } setQ(e.target.value); setOpen(true); setHi(-1); }}
        onFocus={(e) => { if (!user) { e.target.blur(); return requireAccount('search'); } setOpen(true); }} onKeyDown={onKey}
      />
      <button type="submit" className="hsearch-btn" aria-label="Search"><Icon name="search" size={18} stroke={2.4} /></button>
      {open && user && !q.trim() && searches.length > 0 && (
        <div className="hsearch-pop">
          <div className="hs-recent-head">
            <span>Recent searches</span>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={clearSearches}>Clear</button>
          </div>
          {searches.slice(0, 8).map((t) => (
            <button type="button" key={t} onMouseDown={(e) => e.preventDefault()} onClick={() => { setQ(t); go(`/products?q=${encodeURIComponent(t)}`, t); }}>
              <span className="hs-ic"><Icon name="clock" size={16} /></span>
              <span className="hs-label">{t}</span>
            </button>
          ))}
        </div>
      )}
      {open && items.length > 0 && (
        <div className="hsearch-pop">
          {items.map((it, k) => (
            <button type="button" key={it.kind + it.to} className={k === hi ? 'hi' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => go(it.to, q.trim())}>
              <span className="hs-ic"><Icon name={it.icon} size={16} /></span>
              <span className="hs-label">{it.label}{it.sub ? <small> · {it.sub}</small> : null}</span>
              <span className="hs-kind">{it.kind}</span>
            </button>
          ))}
          <button type="button" className="hs-all" onMouseDown={(e) => e.preventDefault()} onClick={() => go(`/products?q=${encodeURIComponent(q.trim())}`, q.trim())}>
            See all results for “{q.trim()}” →
          </button>
        </div>
      )}
    </form>
  );
}
