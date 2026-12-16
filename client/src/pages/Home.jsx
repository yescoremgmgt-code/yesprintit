import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { Link } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { Icon, Modal } from '../components/ui.jsx';
import { TemplateCard, TemplatePhotos } from '../components/ProductCard.jsx';
import { BannerSlider, CategoryStrip, TrustStrip, Row, MiniCard, DesignCard, ProfessionTile, FeedCard } from '../components/StoreRows.jsx';
import { waLink } from '../lib/format.js';
import { createMatcher } from '../lib/catalog.js';
import { getRecent } from '../lib/recent.js';
import { useCatalog } from './Shop.jsx';

const CLIENTS = ['Shri Surgicare Hospital', 'Niramaya Hospital', 'NextGen Hospital', 'Prince Hospital', 'Fortis Care', 'Multicare Health Point Hospital', 'Sunrise Multispeciality Hospital'];

const INDUSTRIES = [
  ['steth', 'Doctors, Hospitals & Clinics', 'Doctor file covers, prescription pads, letterheads & medical stationery.', '/templates?industry=Dental'],
  ['cap', 'Coaching & Institutions', 'School file covers, certificates, brochures, ID cards & stationery for schools, colleges and coaching institutes.', '/products/school-file-covers'],
  ['fork', 'Hotels, Restaurants & Retail', 'Menu cards, loyalty cards, packaging & promotional materials for F&B and retail brands.', '/products?category=Packaging'],
  ['scale', 'CA & Advocates', 'Professional file covers, letterheads, folders, visiting cards & legal stationery for CA firms and advocates.', '/products/ca-file-covers'],
];

const STEPS = [
  ['Choose or Upload', 'Pick a ready template or upload your own artwork.'],
  ['Customise', 'Select pockets, spine, clip, lamination and quantity.'],
  ['Approve Proof', 'Receive a digital proof and confirm before we go to press.'],
  ['Print & Finish', 'Offset and digital presses with lamination and premium finishing.'],
  ['PAN India Delivery', 'Quality-checked, securely packed and delivered across India.'],
];

const FAQ = [
  ['Is there a minimum order quantity?', 'No minimum order quantity — you can order any quantity you need. Larger quantities get a lower price per piece.'],
  ['Do you deliver across India?', 'Yes. We deliver PAN India. Shipping is calculated from your pincode and the weight of your order at checkout.'],
  ['Can I use my own design?', 'Yes. Choose "Upload your design" on any product and upload a PDF, CDR, AI, PSD, JPG or PNG file (up to 25 MB).'],
  ['Will I see my design before printing?', 'Always. We send a digital proof to your account. Printing starts only after you approve it.'],
  ['How do I pay?', 'Smaller orders can be paid Cash on Delivery. Bigger orders need a part advance before printing, and the balance before dispatch.'],
];

const DEFAULT_ROWS = [
  { key: 'design_feed', title: 'Designs for you', active: true },
  { key: 'bestsellers', title: 'Best Sellers', active: true },
  { key: 'professions', title: 'Shop by Profession', active: true },
  { key: 'recent', title: 'Recently Viewed', active: true },
  { key: 'categories', title: '', active: true },
  { key: 'new_designs', title: 'New Designs', active: true },
];
const describe = (c) => [c.templates ? `${c.templates} design${c.templates === 1 ? '' : 's'}` : '', c.products ? `${c.products} product${c.products === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');

// Same random order while the customer browses (this visit), a new order on the next visit.
function sessionSeed() {
  try {
    let v = Number(sessionStorage.getItem('yp_seed'));
    if (!v) sessionStorage.setItem('yp_seed', String((v = Math.floor(Math.random() * 1e9) + 1)));
    return v;
  } catch {
    return 12345;
  }
}
function shuffled(list, seed) {
  const a = [...list];
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const FEED_STEP = 12;

/** "Designs for you": uploaded designs in random order, with quick profession filters. */
function DesignFeed({ title, templates, byId, industries }) {
  const [ind, setInd] = useState('');
  const [n, setN] = useState(FEED_STEP);
  const [seed] = useState(sessionSeed);
  const all = useMemo(() => {
    const withPhoto = templates.filter((t) => t.images?.length);
    const without = templates.filter((t) => !t.images?.length);
    return [...shuffled(withPhoto, seed), ...shuffled(without, seed)];
  }, [templates, seed]);
  const list = ind ? all.filter((t) => t.industry === ind) : all;
  const used = industries.filter((i) => all.some((t) => t.industry === i));
  if (!all.length) return null;
  return (
    <section className="srow dfeed">
      <div className="container">
        <div className="srow-head">
          <h2>{title || 'Designs for you'}</h2>
          <Link to="/templates" className="srow-all">See all <Icon name="arrow" size={15} /></Link>
        </div>
        {used.length > 1 && (
          <div className="dfeed-chips">
            <button className={`chip ${!ind ? 'active' : ''}`} onClick={() => { setInd(''); setN(FEED_STEP); }}>All designs</button>
            {used.map((i) => <button key={i} className={`chip ${ind === i ? 'active' : ''}`} onClick={() => { setInd(i); setN(FEED_STEP); }}>{i}</button>)}
          </div>
        )}
        <div className="dfeed-grid">
          {list.slice(0, n).map((t) => <FeedCard key={t.id} t={t} product={byId[t.product_id]} />)}
        </div>
        {n < list.length && (
          <div className="center" style={{ marginTop: 18 }}>
            <button className="btn btn-soft" onClick={() => setN((x) => x + FEED_STEP * 2)}>Show more designs ({list.length - n} more)</button>
          </div>
        )}
      </div>
    </section>
  );
}

function RowSkeleton() {
  return (
    <section className="srow">
      <div className="container">
        <div className="srow-head"><span className="sk sk-title" /></div>
        <div className="srow-track">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="mcard sk-card"><div className="mcard-img sk" /><div className="mcard-body"><span className="sk sk-line" /><span className="sk sk-line short" /></div></div>)}</div>
      </div>
    </section>
  );
}

export default function Home() {
  const { config } = useStore();
  const [templates, setTemplates] = useState([]);
  const [industry, setIndustry] = useState('');
  const [preview, setPreview] = useState(null);
  const [recent] = useState(getRecent);
  const catalog = useCatalog(true);
  const m = useMemo(() => (catalog ? createMatcher(catalog) : null), [catalog]);

  useEffect(() => {
    api(`/api/templates${industry ? `?industry=${encodeURIComponent(industry)}` : ''}`).then(setTemplates).catch(() => {});
  }, [industry]);
  useEffect(() => {
    if (window.location.hash) setTimeout(() => document.querySelector(window.location.hash)?.scrollIntoView({ behavior: 'smooth' }), 100);
  }, []);

  const b = config?.business || {};
  const hp = config?.homepage || {};
  const banners = (hp.banners || []).filter((x) => x.active !== false && x.image);
  let rows = hp.rows?.length ? hp.rows : DEFAULT_ROWS;
  if (!rows.some((r) => r.key === 'design_feed')) rows = [DEFAULT_ROWS[0], ...rows]; // stores saved before this version
  rows = rows.filter((r) => r.active !== false);
  const hiddenCats = new Set(hp.hidden_categories || []);

  const products = catalog?.products || [];
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const best = hp.bestseller_ids?.length ? hp.bestseller_ids.map((id) => byId[id]).filter(Boolean) : products.filter((p) => p.featured);
  const bestSet = new Set(best.map((p) => p.id));
  const topCats = m ? m.C.tops : [];
  const topProfs = m ? m.P.tops : [];
  const topNames = (list) => list.slice(0, 4).map((n) => n.name).join(', ');

  function renderRow(r) {
    if (!m) return null;
    switch (r.key) {
      case 'design_feed':
        return <DesignFeed key={r.key} title={r.title} templates={catalog.templates} byId={byId} industries={config?.industries || []} />;
      case 'bestsellers':
        return best.length > 0 && (
          <Row key={r.key} title={r.title || 'Best Sellers'} seeAll="/products">
            {best.map((p) => <MiniCard key={p.id} p={p} best />)}
          </Row>
        );
      case 'professions':
        return topProfs.length > 0 && (
          <Row key={r.key} title={r.title || 'Shop by Profession'} seeAll="/shop?first=profession" className="srow-prof">
            {topProfs.map((n) => <ProfessionTile key={n.id} n={n} sub={describe(m.count(null, n.id))} />)}
          </Row>
        );
      case 'recent': {
        const list = recent.map((slug) => products.find((p) => p.slug === slug)).filter(Boolean);
        return list.length > 0 && (
          <Row key={r.key} title={r.title || 'Recently Viewed'}>
            {list.map((p) => <MiniCard key={p.id} p={p} best={bestSet.has(p.id)} />)}
          </Row>
        );
      }
      case 'categories':
        return topCats.filter((c) => !hiddenCats.has(c.id)).map((c) => {
          const list = m.results(c.id, null).products;
          return list.length > 0 && (
            <Row key={`cat-${c.id}`} title={c.name} seeAll={`/shop?first=category&cat=${c.id}`}>
              {list.map((p) => <MiniCard key={p.id} p={p} best={bestSet.has(p.id)} />)}
            </Row>
          );
        });
      case 'new_designs': {
        const list = [...catalog.templates].sort((a, b2) => (b2.tags?.includes('new') ? 1 : 0) - (a.tags?.includes('new') ? 1 : 0) || b2.id - a.id).slice(0, 14);
        return list.length > 0 && (
          <Row key={r.key} title={r.title || 'New Designs'} seeAll="/templates">
            {list.map((t) => <DesignCard key={t.id} t={t} />)}
          </Row>
        );
      }
      default:
        return null;
    }
  }

  return (
    <div className="home-store">
      <CategoryStrip categories={topCats} />
      <BannerSlider banners={banners} />
      <TrustStrip />

      {hp.show_choice_buttons && (
        <section className="hero hero-mini">
          <div className="container">
            <div className="choice-row">
              <Link to="/shop?first=category" className="choice-card">
                <span className="choice-icon"><Icon name="layers" size={26} /></span>
                <span className="choice-text"><b><span className="desk-inline">Shop by Product Category</span><span className="mob-inline">Shop by Category</span></b><small>{topNames(topCats) || 'File covers, brochures, letter heads'}…</small></span>
                <Icon name="arrow" size={20} />
              </Link>
              <Link to="/shop?first=profession" className="choice-card">
                <span className="choice-icon"><Icon name="users" size={26} /></span>
                <span className="choice-text"><b>Shop by Profession</b><small>{topNames(topProfs) || 'Medical, education, advocate, CA'}…</small></span>
                <Icon name="arrow" size={20} />
              </Link>
            </div>
          </div>
        </section>
      )}

      <div className="store-rows">
        {!catalog ? <><RowSkeleton /><RowSkeleton /></> : rows.map(renderRow)}
      </div>

      <div className="marquee">
        <div className="center eyebrow" style={{ color: 'var(--muted)', marginBottom: 16 }}>Trusted by businesses across India</div>
        <div className="marquee-track">
          {[...CLIENTS, ...CLIENTS].map((c, i) => <span key={i}>{c}</span>)}
        </div>
      </div>

      <section className="section section-dark">
        <div className="container">
          <div className="section-head center">
            <div className="eyebrow">File cover template studio</div>
            <h2>Choose in minutes, not days</h2>
            <p>Explore professionally designed file cover templates for doctors, hospitals, clinics, dental practices, diagnostic labs, CAs and advocates. Pick your design, add your details and get it printed.</p>
          </div>
          <div className="chips" style={{ justifyContent: 'center', marginBottom: 32 }}>
            <button className={`chip ${!industry ? 'active' : ''}`} onClick={() => setIndustry('')}>All</button>
            {(config?.industries || []).map((i) => (
              <button key={i} className={`chip ${industry === i ? 'active' : ''}`} onClick={() => setIndustry(i)}>{i}</button>
            ))}
          </div>
          <div className="grid g3">
            {templates.slice(0, 6).map((t) => <TemplateCard key={t.id} t={t} onPreview={setPreview} />)}
          </div>
          <div className="center" style={{ marginTop: 36 }}>
            <Link to="/templates" className="btn btn-ghost btn-lg">Browse All Templates →</Link>
          </div>
        </div>
      </section>

      <section className="section" id="industries">
        <div className="container">
          <div className="section-head center">
            <div className="eyebrow">Industries we serve</div>
            <h2>Printing for every profession</h2>
          </div>
          <div className="grid g4">
            {INDUSTRIES.map(([icon, title, text, to]) => (
              <div key={title} className="ind-card">
                <span className="cat-icon"><Icon name={icon} size={22} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                <Link to={to} className="small" style={{ fontWeight: 600 }}>Learn more →</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-dark">
        <div className="container">
          <div className="section-head center">
            <div className="eyebrow">How it works</div>
            <h2>Our Printing Process</h2>
          </div>
          <div className="grid g5">
            {STEPS.map(([t, d], i) => (
              <div key={t} className="step-card">
                <div className="num">0{i + 1}</div>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="quote-card">
            <div className="stars">★★★★★</div>
            <blockquote>“YES Print House transformed our patient stationery. The file covers are premium and delivery is always on time.”</blockquote>
            <b style={{ color: 'var(--ink)' }}>Dr. Anjali Mehta</b>
            <div className="small muted">Director, Sunrise Multispeciality Hospital</div>
          </div>
        </div>
      </section>

      <section className="section section-alt">
        <div className="container">
          <div className="section-head center">
            <div className="eyebrow">Questions</div>
            <h2>Frequently Asked Questions</h2>
          </div>
          <div className="faq">
            {FAQ.map(([q, a], i) => (
              <details key={q} open={i === 0}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="cta-band">
            <h2>Ready to print? Always Yes.</h2>
            <p>Order online with live pricing, or get a free quote for bulk and custom jobs.</p>
            <div className="row" style={{ justifyContent: 'center', marginTop: 24, gap: 14 }}>
              <Link to="/products" className="btn btn-light btn-lg">Start your order</Link>
              <a href={waLink(b.whatsapp)} target="_blank" rel="noreferrer" className="btn btn-wa btn-lg"><Icon name="chat" size={18} /> Quote on WhatsApp</a>
            </div>
          </div>
        </div>
      </section>

      {preview && (
        <Modal onClose={() => setPreview(null)}>
          <TemplatePhotos key={preview.id} t={preview} style={{ aspectRatio: '16/10' }} />
          <div className="card-pad row">
            <div>
              <div className="small muted">{preview.industry}</div>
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
