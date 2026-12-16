// Marketplace-style building blocks for the home page (Amazon / Flipkart look):
// banner slider, category strip, horizontal product rows and compact cards.
import { useEffect, useRef, useState } from 'react';
import { Link } from '../lib/router.jsx';
import { assetUrl } from '../lib/api.js';
import { Icon, Thumb } from './ui.jsx';
import { inr, startingPrice } from '../lib/format.js';
import { iconFor } from '../lib/catalog.js';

/** ★★★★☆ 4.3 (12) — only shown when there are real reviews. */
export function Stars({ rating, size = 'sm', showCount = true }) {
  if (!rating?.count) return null;
  const pct = Math.max(0, Math.min(100, (rating.avg / 5) * 100));
  return (
    <span className={`stars-line stars-${size}`} title={`${rating.avg} out of 5`}>
      <span className="stars-bar" aria-hidden="true">
        <span className="stars-empty">★★★★★</span>
        <span className="stars-full" style={{ width: `${pct}%` }}>★★★★★</span>
      </span>
      <b>{rating.avg.toFixed(1)}</b>
      {showCount && <span className="stars-count">({rating.count.toLocaleString('en-IN')})</span>}
    </span>
  );
}

/** Small product card used in the rows. */
export function MiniCard({ p, best }) {
  return (
    <Link to={`/products/${p.slug}`} className="mcard">
      <div className="mcard-img">
        <Thumb src={p.images?.[0]} name={p.name} category={p.category} />
        {best && <span className="mbadge">Bestseller</span>}
      </div>
      <div className="mcard-body">
        <div className="mcard-name">{p.name}</div>
        <Stars rating={p.rating} />
        <div className="mcard-price"><span>From </span><b>{inr(startingPrice(p))}</b><span>/piece</span></div>
        <div className="mcard-note"><Icon name="check" size={13} stroke={3} /> No minimum order</div>
      </div>
    </Link>
  );
}

/** Small design (template) card. */
export function DesignCard({ t }) {
  return (
    <Link to={`/products/${t.product_slug}?template=${t.id}`} className="mcard dcard">
      <div className="mcard-img">
        <Thumb src={t.images?.[0]} name={t.name} category="File Covers" />
        {t.tags?.includes('new') ? <span className="mbadge mbadge-new">New</span> : t.tags?.includes('popular') ? <span className="mbadge">★ Popular</span> : null}
      </div>
      <div className="mcard-body">
        <div className="mcard-sub">{t.industry || t.product_name}</div>
        <div className="mcard-name">{t.name}</div>
        <div className="mcard-cta">Use this design →</div>
      </div>
    </Link>
  );
}

/** A titled, sideways-scrolling row. Arrows on computers, swipe on phones. */
export function Row({ title, seeAll, children, className = '' }) {
  const track = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const check = () => {
    const el = track.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  };
  useEffect(() => {
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [children]);
  const go = (d) => track.current?.scrollBy({ left: d * track.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className={`srow ${className}`}>
      <div className="container">
        <div className="srow-head">
          <h2>{title}</h2>
          {seeAll && <Link to={seeAll} className="srow-all">See all <Icon name="arrow" size={15} /></Link>}
        </div>
        <div className="srow-wrap">
          {!edge.start && <button className="srow-arrow left" onClick={() => go(-1)} aria-label="Previous"><Icon name="back" size={20} /></button>}
          <div className="srow-track" ref={track} onScroll={check}>{children}</div>
          {!edge.end && <button className="srow-arrow right" onClick={() => go(1)} aria-label="Next"><Icon name="arrow" size={20} /></button>}
        </div>
      </div>
    </section>
  );
}

/** Round icons for the main categories, right under the header. */
export function CategoryStrip({ categories }) {
  if (!categories.length) return null;
  return (
    <nav className="cat-strip" aria-label="Product categories">
      <div className="container cat-strip-track">
        {categories.map((n) => (
          <Link key={n.id} to={`/shop?first=category&cat=${n.id}`} className="cs-item">
            <span className={`cs-icon ${n.image ? 'has-photo' : ''}`}>
              {n.image ? <img src={assetUrl(n.image)} alt="" loading="lazy" /> : <Icon name={iconFor('category', n.name)} size={24} stroke={1.8} />}
            </span>
            <span className="cs-name">{n.name}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** Profession tiles inside a row. */
export function ProfessionTile({ n, sub }) {
  return (
    <Link to={`/shop?first=profession&prof=${n.id}`} className="ptile">
      <span className={`cs-icon ${n.image ? 'has-photo' : ''}`}>
        {n.image ? <img src={assetUrl(n.image)} alt="" loading="lazy" /> : <Icon name={iconFor('profession', n.name)} size={28} stroke={1.8} />}
      </span>
      <b>{n.name}</b>
      {sub && <small>{sub}</small>}
    </Link>
  );
}

/** Auto-playing banner slider. Uses the mobile picture on phones when there is one. */
export function BannerSlider({ banners }) {
  const track = useRef(null);
  const [i, setI] = useState(0);
  const paused = useRef(false);
  const n = banners.length;
  const goTo = (k) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: ((k + n) % n) * el.clientWidth, behavior: 'smooth' });
  };
  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => {
      if (!paused.current && !document.hidden) goTo(i + 1);
    }, 5000);
    return () => clearInterval(t);
  }, [i, n]);
  if (!n) return null;
  const onScroll = () => {
    const el = track.current;
    if (el) setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
  };
  const inner = (b) => (
    <picture>
      {b.mobile_image && <source media="(max-width: 700px)" srcSet={assetUrl(b.mobile_image)} />}
      <img src={assetUrl(b.image)} alt={b.title || 'Offer'} loading="eager" />
    </picture>
  );
  const isExternal = (l) => /^https?:/.test(l);
  return (
    <section className="banner-wrap">
      <div className="container">
        <div className="banner" onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)} onTouchStart={() => (paused.current = true)}>
          <div className="banner-track" ref={track} onScroll={onScroll}>
            {banners.map((b, k) => (
              <div className="banner-slide" key={k}>
                {b.link ? (isExternal(b.link) ? <a href={b.link} target="_blank" rel="noreferrer">{inner(b)}</a> : <Link to={b.link}>{inner(b)}</Link>) : inner(b)}
              </div>
            ))}
          </div>
          {n > 1 && (
            <>
              <button className="banner-arrow left" onClick={() => goTo(i - 1)} aria-label="Previous banner"><Icon name="back" size={20} /></button>
              <button className="banner-arrow right" onClick={() => goTo(i + 1)} aria-label="Next banner"><Icon name="arrow" size={20} /></button>
              <div className="banner-dots">
                {banners.map((_, k) => <button key={k} className={k === i ? 'on' : ''} onClick={() => goTo(k)} aria-label={`Banner ${k + 1}`} />)}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export function TrustStrip() {
  const items = [['check', 'No minimum order'], ['eye', 'Proof before print'], ['truck', 'PAN India delivery'], ['shield', 'Quality checked'], ['receipt', 'GST invoice']];
  return (
    <div className="trust-strip">
      <div className="container trust-strip-track">
        {items.map(([ic, t]) => <span key={t}><Icon name={ic} size={16} stroke={2.2} /> {t}</span>)}
      </div>
    </div>
  );
}

/** Big design card for the "Designs for you" feed. */
export function FeedCard({ t, product }) {
  return (
    <Link to={`/products/${t.product_slug}?template=${t.id}`} className="mcard fcard">
      <div className="mcard-img">
        <Thumb src={t.images?.[0]} name={t.name} category="File Covers" />
        {t.tags?.includes('new') ? <span className="mbadge mbadge-new">New</span> : t.tags?.includes('popular') ? <span className="mbadge">★ Popular</span> : null}
        {t.images?.length > 1 && <span className="fcard-count"><Icon name="image" size={12} /> {t.images.length}</span>}
      </div>
      <div className="mcard-body">
        <div className="mcard-sub">{t.industry || t.product_name}</div>
        <div className="mcard-name">{t.name}</div>
        <div className="fcard-for">{t.product_name}</div>
        {product && <div className="mcard-price"><span>From </span><b>{inr(startingPrice(product))}</b><span>/piece</span></div>}
        <div className="fcard-btn">Use this design</div>
      </div>
    </Link>
  );
}
