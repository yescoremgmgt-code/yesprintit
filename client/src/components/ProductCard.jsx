import { useState } from 'react';
import { Link } from '../lib/router.jsx';
import { Thumb } from './ui.jsx';
import { inr, startingPrice } from '../lib/format.js';
import { Stars } from './StoreRows.jsx';

export function ProductCard({ p, tag }) {
  return (
    <div className="card product-card">
      <Link to={`/products/${p.slug}`}>
        <Thumb src={p.images?.[0]} name={p.name} category={p.category}>
          {tag && <span className="tag">{tag}</span>}
        </Thumb>
      </Link>
      <div className="body">
        <h3>{p.name}</h3>
        <Stars rating={p.rating} />
        <p>{p.short}</p>
        <div className="price-from">Starting from {inr(startingPrice(p))} / piece</div>
        <div className="spacer" />
        <Link to={`/products/${p.slug}`} className="btn btn-primary btn-sm btn-block">Customise &amp; Order</Link>
      </div>
    </div>
  );
}

export function TagBadges({ tags }) {
  if (!tags?.length) return null;
  return (
    <span className="tpl-badges">
      {tags.map((g) => <span key={g} className={`tag-badge tag-${g}`}>{g === 'popular' ? '★ Popular' : 'New'}</span>)}
    </span>
  );
}

/** Big photo + labelled thumbnails (Front / Back / Inside…) for a template. */
export function TemplatePhotos({ t, style }) {
  const [i, setI] = useState(0);
  const imgs = t.images || [];
  const label = (k) => t.image_labels?.[k] || (k === 0 ? 'Front' : k === 1 ? 'Back' : 'Photo');
  return (
    <div>
      <Thumb src={imgs[i] || imgs[0]} name={t.name} category="File Covers" style={style}>
        {imgs.length > 1 && <span className="photo-count">{label(i)}</span>}
      </Thumb>
      {imgs.length > 1 && (
        <div className="label-thumbs">
          {imgs.map((src, k) => (
            <button key={src + k} type="button" className={k === i ? 'active' : ''} onClick={() => setI(k)}>
              <Thumb src={src} name={label(k)} category="File Covers" />
              <span>{label(k)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TemplateCard({ t, onPreview, light }) {
  return (
    <div className={`tpl-card ${light ? 'tpl-light' : ''}`}>
      <Thumb src={t.images?.[0]} name={t.name} category="File Covers">
        <TagBadges tags={t.tags} />
        {t.images?.length > 1 && <span className="photo-count">{t.images.length} photos</span>}
      </Thumb>
      <div className="body">
        <div className="ind">{t.industry}</div>
        <h3>{t.name}</h3>
        <div className="row" style={{ gap: 8 }}>
          <button className={`btn btn-sm ${light ? 'btn-outline' : 'btn-ghost'}`} style={{ flex: 1 }} onClick={() => onPreview?.(t)}>Preview</button>
          <Link to={`/products/${t.product_slug}?template=${t.id}`} className="btn btn-primary btn-sm" style={{ flex: 1 }}>Use Design →</Link>
        </div>
      </div>
    </div>
  );
}
