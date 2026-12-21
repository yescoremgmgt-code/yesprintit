import { useEffect, useMemo, useState } from 'react';
import { api, uploadFile, assetUrl } from '../lib/api.js';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore, setPendingAdd } from '../lib/store.jsx';
import { Icon, Thumb, Spinner, ErrorBox, Modal } from '../components/ui.jsx';
import { TemplatePhotos, TagBadges } from '../components/ProductCard.jsx';
import { inr, fmtSize, waLink } from '../lib/format.js';
import { priceLine, slabPrice } from '../../../shared/pricing.js';
import { Stars } from '../components/StoreRows.jsx';
import { ProductReviews } from '../components/Reviews.jsx';

export default function ProductDetail({ slug }) {
  const { query, navigate, path } = useRouter();
  const { config, user, addToCart, notify, addRecent, requireAccount } = useStore();
  const [p, setP] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [img, setImg] = useState(0);
  const [options, setOptions] = useState({});
  const [qty, setQty] = useState(100);
  const [mode, setMode] = useState('template');
  const [templateId, setTemplateId] = useState(null);
  const [details, setDetails] = useState('');
  const [logo, setLogo] = useState(null);
  const [file, setFile] = useState(null);
  const [instructions, setInstructions] = useState('');
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(null);

  useEffect(() => {
    setP(null);
    setNotFound(false);
    api(`/api/products/${slug}`)
      .then((prod) => {
        setP(prod);
        addRecent(prod.slug);
        setImg(0);
        setOptions(Object.fromEntries((prod.options || []).map((o) => [o.key, o.choices[0]?.label])));
        setQty(prod.slabs?.[0]?.min_qty || 100);
        const hasTpl = prod.uses_templates && prod.templates?.length;
        setMode(hasTpl ? 'template' : 'upload');
        const fromQuery = Number(query.get('template'));
        setTemplateId(hasTpl ? (prod.templates.find((t) => t.id === fromQuery) || prod.templates[0]).id : null);
        document.title = `${prod.name} | YES Print`;
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  const price = useMemo(() => {
    if (!p || !config) return null;
    try {
      return priceLine(p, { qty, options, designMode: mode }, config);
    } catch {
      return null;
    }
  }, [p, qty, options, mode, config]);

  if (notFound) return <div className="container empty"><h2>Product not found</h2><Link to="/products">Back to products</Link></div>;
  if (!p || !config) return <Spinner />;

  const templates = p.uses_templates ? p.templates || [] : [];
  const tpl = templates.find((t) => t.id === templateId);
  const images = p.images || [];
  const slabs = [...(p.slabs || [])].sort((a, b) => a.min_qty - b.min_qty);
  const currentSlab = slabPrice(slabs, qty);

  async function doUpload(f, kind) {
    setError('');
    if (f.size > 25 * 1024 * 1024) return setError('File is larger than 25 MB. Please compress it or send it on WhatsApp.');
    setProgress(0);
    try {
      const r = await uploadFile(f, 'design', setProgress);
      if (kind === 'logo') setLogo({ id: r.id, name: r.name, size: r.size });
      else setFile({ id: r.id, name: r.name, size: r.size });
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress(null);
    }
  }

  function add(goCheckout) {
    setError('');
    if (!(qty >= 1)) return setError('Enter a quantity');
    const design = { mode };
    if (mode === 'template') {
      if (!tpl) return setError('Choose a template');
      if (details.trim().length < 5) return setError('Add the details to print on your template (name, clinic/firm, address, phone…)');
      Object.assign(design, { template_id: tpl.id, template_name: tpl.name, template_image: tpl.images?.[0] || null, details: details.trim() });
      if (logo) Object.assign(design, { logo_file_id: logo.id, logo_name: logo.name });
    } else {
      if (!file) return setError('Upload your design file');
      Object.assign(design, { file_id: file.id, file_name: file.name, instructions: instructions.trim() });
    }
    const item = { product_id: p.id, slug: p.slug, name: p.name, category: p.category, image: images[0] || null, qty: Math.floor(qty), options, design };
    if (!user) {
      // keep what they chose; it goes into the cart right after they sign up / log in
      setPendingAdd(item, goCheckout);
      requireAccount('cart');
      return;
    }
    addToCart(item);
    notify(`${p.name} added to cart`);
    navigate(goCheckout ? '/checkout' : '/cart');
  }

  const loginLink = `/login?next=${encodeURIComponent(path + window.location.search)}`;

  return (
    <div className="container">
      <div className="crumbs dark" style={{ color: 'var(--muted)', paddingTop: 22 }}>
        <Link to="/">Home</Link> › <Link to="/products">Products</Link> › {p.name}
      </div>
      <div className="pd" style={{ paddingTop: 18 }}>
        {/* ---- left: gallery + description ---- */}
        <div className="sticky-col">
          {mode === 'template' && tpl ? (
            <div className="gallery-tpl">
              <TemplatePhotos key={tpl.id} t={tpl} style={{ aspectRatio: '4/3', borderRadius: 'var(--radius)', border: '1px solid var(--line)' }} />
              <div className="small muted" style={{ marginTop: 8 }}>Selected design: <b style={{ color: 'var(--ink)' }}>{tpl.name}</b></div>
            </div>
          ) : (
            <div className="gallery-main" style={{ cursor: images.length ? 'zoom-in' : 'default' }} onClick={() => images[img] && setZoom(images[img])}>
              <Thumb src={images[img]} name={p.name} category={p.category} style={{ height: '100%' }} />
            </div>
          )}
          {!(mode === 'template' && tpl) && images.length > 1 && (
            <div className="gallery-thumbs">
              {images.map((src, i) => (
                <button key={src} className={i === img ? 'active' : ''} onClick={() => setImg(i)}><img src={assetUrl(src)} alt="" /></button>
              ))}
            </div>
          )}
          <div className="desk-only" style={{ marginTop: 26 }}>
            <h3 style={{ fontSize: '1.05rem' }}>About this product</h3>
            <p className="muted" style={{ whiteSpace: 'pre-line' }}>{p.description}</p>
            <div className="row small muted" style={{ gap: 18 }}>
              <span className="row" style={{ gap: 6 }}><Icon name="check" size={16} /> Proof before print</span>
              <span className="row" style={{ gap: 6 }}><Icon name="truck" size={16} /> PAN India delivery</span>
              <span className="row" style={{ gap: 6 }}><Icon name="shield" size={16} /> Quality checked</span>
            </div>
          </div>
        </div>

        {/* ---- right: configurator ---- */}
        <div>
          <div className="eyebrow">{p.category}</div>
          <h1 style={{ fontSize: 'clamp(1.8rem, 3vw, 2.4rem)' }}>{p.name}</h1>
          {p.rating?.count > 0 && (
            <a href="#reviews" className="pd-rating" onClick={(e) => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' }); }}>
              <Stars rating={p.rating} showCount={false} /> <span>{p.rating.count} rating{p.rating.count === 1 ? '' : 's'}</span>
            </a>
          )}
          <p className="muted">{p.short}</p>

          {/* design */}
          <div className="opt-group" style={{ marginTop: 24 }}>
            <span className="opt-title">1. Your design</span>
            {templates.length > 0 && p.allow_upload ? (
              <div className="tabs">
                <button className={mode === 'template' ? 'active' : ''} onClick={() => setMode('template')}>Choose a template</button>
                <button className={mode === 'upload' ? 'active' : ''} onClick={() => setMode('upload')}>Upload your design</button>
              </div>
            ) : null}

            {mode === 'template' ? (
              <div className="stack">
                <div className="tpl-pick">
                  {templates.map((t) => (
                    <button key={t.id} className={t.id === templateId ? 'active' : ''} onClick={() => setTemplateId(t.id)} title={t.name}>
                      <Thumb src={t.images?.[0]} name={t.industry} category="File Covers"><TagBadges tags={t.tags} /></Thumb>
                      <span className="n">{t.name}</span>
                    </button>
                  ))}
                </div>
                <div className="field">
                  <label>Details to print on the template *</label>
                  <textarea className="input" value={details} onChange={(e) => setDetails(e.target.value)}
                    placeholder={'e.g. Dr. Rajat Goel, M.D.S.\nGoel Dental Clinic\nSCO 12, VIP Road, Zirakpur\n+91 98xxxxxx10 · Timings 10am–7pm'} />
                  <span className="tiny muted">Our designers place these on your chosen template and send you a proof to approve.</span>
                </div>
                <div className="field">
                  <label>Your logo (optional)</label>
                  {logo ? (
                    <div className="info-box row"><Icon name="image" size={18} /> {logo.name} <span className="muted tiny">{fmtSize(logo.size)}</span><div className="spacer" /><button className="link-btn" onClick={() => setLogo(null)}>Remove</button></div>
                  ) : user ? (
                    <label className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start' }}>
                      <Icon name="upload" size={16} /> Upload logo
                      <input type="file" hidden accept=".png,.jpg,.jpeg,.pdf,.cdr,.ai,.svg,.eps" onChange={(e) => e.target.files[0] && doUpload(e.target.files[0], 'logo')} />
                    </label>
                  ) : (
                    <span className="small muted"><Link to={loginLink}>Log in</Link> to upload a logo.</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="stack">
                {file ? (
                  <div className="ok-box row"><Icon name="file" size={18} /> <b>{file.name}</b> <span className="tiny">{fmtSize(file.size)}</span><div className="spacer" /><button className="link-btn" onClick={() => setFile(null)}>Change</button></div>
                ) : user ? (
                  <label className="dropzone">
                    <Icon name="upload" size={28} style={{ color: 'var(--brand)' }} />
                    <div style={{ fontWeight: 600, color: 'var(--ink)', marginTop: 8 }}>Click to upload your print-ready design</div>
                    <div className="tiny muted">PDF, CDR, AI, PSD, EPS, JPG, PNG, ZIP · up to 25 MB</div>
                    <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp,.cdr,.ai,.psd,.eps,.svg,.zip,.tif,.tiff" onChange={(e) => e.target.files[0] && doUpload(e.target.files[0], 'design')} />
                  </label>
                ) : (
                  <div className="info-box">Please <a href={loginLink} onClick={(e) => { e.preventDefault(); requireAccount('upload'); }}><b>create a free account or log in</b></a> to upload your design. It takes 30 seconds.</div>
                )}
                {Number(config.design?.upload_charge) > 0 && (
                  <div className="tiny muted">Own-design handling charge: {inr(config.design.upload_charge)} per item (file check &amp; print setup).</div>
                )}
                <div className="field">
                  <label>Instructions for our team (optional)</label>
                  <textarea className="input" style={{ minHeight: 70 }} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. Use the blue version, change phone number to…" />
                </div>
              </div>
            )}
            {progress !== null && <div className="progress"><div style={{ width: `${progress}%` }} /></div>}
          </div>

          {/* options */}
          {(p.options || []).length > 0 && <span className="opt-title">2. Options</span>}
          {(p.options || []).map((o) => (
            <div key={o.key} className="opt-group">
              <label className="small muted" style={{ fontWeight: 600 }}>{o.label}</label>
              <div className="opt-choices">
                {o.choices.map((c) => (
                  <button key={c.label} className={`opt ${options[o.key] === c.label ? 'active' : ''}`} onClick={() => setOptions((s) => ({ ...s, [o.key]: c.label }))}>
                    {c.label}
                    <small>{c.price > 0 ? `+ ${inr(c.price)} / pc` : 'Included'}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}

          {/* quantity */}
          <div className="opt-group">
            <span className="opt-title">{(p.options || []).length ? '3' : '2'}. Quantity</span>
            <div className="opt-choices" style={{ marginBottom: 10 }}>
              {slabs.map((s) => (
                <button key={s.min_qty} className={`opt ${qty === s.min_qty ? 'active' : ''}`} onClick={() => setQty(s.min_qty)}>
                  {s.min_qty.toLocaleString('en-IN')} pcs
                  <small>{inr(s.price)} / pc</small>
                </button>
              ))}
            </div>
            <div className="qty-row">
              <input className="input" type="number" min="1" value={qty} onChange={(e) => setQty(Math.max(0, Math.floor(Number(e.target.value))))} />
              <span className="small muted">Any quantity — no minimum. Rate: {inr(currentSlab)} / pc</span>
            </div>
          </div>

          {/* price */}
          {price && (
            <div className="price-box">
              <div className="row" style={{ alignItems: 'baseline' }}>
                <div className="price-big">{inr(price.line_total)}</div>
                <span className="muted small">for {price.qty.toLocaleString('en-IN')} pcs · {inr(price.per_piece)} / pc</span>
              </div>
              <div style={{ marginTop: 10 }}>
                <div className="kv"><span>Base rate</span><span>{inr(price.unit_price)} × {price.qty.toLocaleString('en-IN')}</span></div>
                {price.addon_per_piece > 0 && <div className="kv"><span>Options</span><span>+ {inr(price.addon_per_piece)} / pc</span></div>}
                {price.design_charge > 0 && <div className="kv"><span>Own-design handling</span><span>{inr(price.design_charge)}</span></div>}
              </div>
              <div className="tiny muted" style={{ marginTop: 6 }}>
                {config.tax?.prices_include_gst ? 'Prices include GST.' : `+ ${config.tax?.gst_percent}% GST`} · Shipping calculated at checkout by pincode.
              </div>
              <ErrorBox error={error} />
              <div className="row" style={{ marginTop: 14 }}>
                <button className="btn btn-primary btn-lg" style={{ flex: 1 }} onClick={() => add(false)} disabled={progress !== null}>
                  <Icon name="cart" size={18} /> Add to cart
                </button>
                <button className="btn btn-outline btn-lg" onClick={() => add(true)} disabled={progress !== null}>Buy now</button>
              </div>
              <a className="btn btn-wa btn-sm btn-block" style={{ marginTop: 10 }} target="_blank" rel="noreferrer"
                href={waLink(config.business?.whatsapp, `Hi YES Print, I need a quote for ${price.qty} ${p.name}.`)}>
                <Icon name="chat" size={16} /> Need help? Ask on WhatsApp
              </a>
            </div>
          )}

          {slabs.length > 1 && (
            <div style={{ marginTop: 22 }}>
              <span className="opt-title">Buy more, save more</span>
              <table className="slab-table">
                <thead><tr><th>Quantity</th><th>Rate / piece</th></tr></thead>
                <tbody>
                  {slabs.map((s, i) => (
                    <tr key={s.min_qty} className={currentSlab === s.price && qty >= s.min_qty && (!slabs[i + 1] || qty < slabs[i + 1].min_qty) ? 'active' : ''}>
                      <td>{s.min_qty.toLocaleString('en-IN')}{slabs[i + 1] ? ` – ${(slabs[i + 1].min_qty - 1).toLocaleString('en-IN')}` : '+'} pcs</td>
                      <td>{inr(s.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mob-only" style={{ marginTop: 26 }}>
            <h3 style={{ fontSize: '1.05rem' }}>About this product</h3>
            <p className="muted" style={{ whiteSpace: 'pre-line' }}>{p.description}</p>
            <div className="row small muted" style={{ gap: 18 }}>
              <span className="row" style={{ gap: 6 }}><Icon name="check" size={16} /> Proof before print</span>
              <span className="row" style={{ gap: 6 }}><Icon name="truck" size={16} /> PAN India delivery</span>
              <span className="row" style={{ gap: 6 }}><Icon name="shield" size={16} /> Quality checked</span>
            </div>
          </div>
        </div>
      </div>
      <ProductReviews slug={p.slug} />
      {zoom && <Modal onClose={() => setZoom(null)}><img src={assetUrl(zoom)} alt={p.name} style={{ width: '100%' }} /></Modal>}
    </div>
  );
}
