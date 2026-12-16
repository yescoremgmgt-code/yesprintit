import { useEffect, useState } from 'react';
import { api, uploadFile, assetUrl } from '../lib/api.js';
import { Link, useRouter } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field } from '../components/ui.jsx';
import { prepareImage, isTouchDevice } from '../lib/image.js';
import { TreeSelect, treeOf } from './Categories.jsx';

export const PHOTO_LABELS = ['Front', 'Back', 'Inside', 'Full spread', 'Mock-up', 'Other'];

/**
 * Upload / remove / reorder photos. First photo is the main one.
 * Photos are shrunk before upload. On phones there is also a "Camera" button.
 * Pass `labels` + `onLabelsChange` to tag each photo (Front / Back / Inside…).
 */
export function ImagesEditor({ images, onChange, labels, onLabelsChange, max = 12 }) {
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const withLabels = Array.isArray(labels) && onLabelsChange;
  const labelAt = (i) => labels?.[i] || (i === 0 ? 'Front' : i === 1 ? 'Back' : 'Other');

  async function add(files) {
    setError('');
    const room = max - images.length;
    if (files.length > room) setError(`Only ${max} photos per item — the extra ${files.length - room} were skipped.`);
    const urls = [];
    for (const f of files.slice(0, Math.max(0, room))) {
      setProgress(0);
      try {
        const r = await uploadFile(await prepareImage(f), 'image', setProgress);
        urls.push(r.url);
      } catch (e) {
        setError(`${f.name}: ${e.message}`);
      }
    }
    setProgress(null);
    if (!urls.length) return;
    onChange([...images, ...urls]);
    if (withLabels) onLabelsChange([...images.map((_, i) => labelAt(i)), ...urls.map((_, j) => labelAt(images.length + j))]);
  }
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= images.length) return;
    const next = [...images];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
    if (withLabels) {
      const l = images.map((_, k) => labelAt(k));
      [l[i], l[j]] = [l[j], l[i]];
      onLabelsChange(l);
    }
  };
  const remove = (i) => {
    onChange(images.filter((_, k) => k !== i));
    if (withLabels) onLabelsChange(images.map((_, k) => labelAt(k)).filter((_, k) => k !== i));
  };
  const setLabel = (i, v) => onLabelsChange(images.map((_, k) => (k === i ? v : labelAt(k))));

  return (
    <div>
      <div className="img-list">
        {images.map((src, i) => (
          <div key={src + i}>
            <div className="img-item">
              <img src={assetUrl(src)} alt="" />
              {i === 0 && <span className="first">Main</span>}
              <button type="button" onClick={() => remove(i)} title="Remove">✕</button>
              {i > 0 && <button type="button" style={{ left: 4, right: 'auto' }} onClick={() => move(i, -1)} title="Move left">←</button>}
            </div>
            {withLabels && (
              <select className="input img-label" value={labelAt(i)} onChange={(e) => setLabel(i, e.target.value)}>
                {PHOTO_LABELS.map((l) => <option key={l}>{l}</option>)}
              </select>
            )}
          </div>
        ))}
        {images.length < max && (
          <label className="img-item img-add">
            <span className="center small"><Icon name="image" size={20} /><br />{isTouchDevice() ? 'Gallery' : 'Add photos'}</span>
            <input type="file" hidden multiple accept="image/*" onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
          </label>
        )}
        {images.length < max && isTouchDevice() && (
          <label className="img-item img-add">
            <span className="center small"><Icon name="camera" size={20} /><br />Camera</span>
            <input type="file" hidden accept="image/*" capture="environment" onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
          </label>
        )}
      </div>
      {progress !== null && <div className="progress" style={{ maxWidth: 300 }}><div style={{ width: `${progress}%` }} /></div>}
      <ErrorBox error={error} />
      <div className="tiny muted" style={{ marginTop: 6 }}>JPG, PNG or WebP. Big photos are shrunk automatically. The first photo is shown on cards.</div>
    </div>
  );
}

const EMPTY = { name: '', slug: '', category: 'File Covers', short: '', description: '', images: [], weight_g: 10, slabs: [{ min_qty: 100, price: 10 }], options: [], uses_templates: false, allow_upload: true, active: true, featured: false, sort: 0, hsn: '', category_id: null, profession_ids: [] };

export function ProductForm({ id }) {
  const { navigate } = useRouter();
  const { notify } = useStore();
  const isNew = id === 'new';
  const [p, setP] = useState(isNew ? EMPTY : null);
  const [tax, setTax] = useState([]);
  useEffect(() => {
    api('/api/admin/taxonomy').then(setTax).catch(() => {});
  }, []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isNew) api('/api/admin/products').then((all) => {
      const found = all.find((x) => String(x.id) === String(id));
      if (found) setP({ ...found, uses_templates: !!found.uses_templates, allow_upload: !!found.allow_upload, active: !!found.active, featured: !!found.featured });
      else setError('Product not found');
    });
  }, [id]);
  if (!p) return error ? <ErrorBox error={error} /> : <Spinner />;

  const set = (k, v) => setP((s) => ({ ...s, [k]: v }));
  const setSlab = (i, k, v) => set('slabs', p.slabs.map((s, j) => (j === i ? { ...s, [k]: v } : s)));
  const setOpt = (i, patch) => set('options', p.options.map((o, j) => (j === i ? { ...o, ...patch } : o)));
  const setChoice = (oi, ci, k, v) => setOpt(oi, { choices: p.options[oi].choices.map((c, j) => (j === ci ? { ...c, [k]: v } : c)) });

  async function save() {
    setBusy(true);
    setError('');
    try {
      const body = { ...p, slabs: p.slabs.map((s) => ({ min_qty: Number(s.min_qty), price: Number(s.price) })), options: p.options.map((o) => ({ ...o, choices: o.choices.map((c) => ({ label: c.label, price: Number(c.price) || 0 })) })) };
      const saved = await api(isNew ? '/api/admin/products' : `/api/admin/products/${id}`, { method: isNew ? 'POST' : 'PUT', body });
      notify('Product saved');
      if (isNew) navigate(`/admin/products/${saved.id}`, { replace: true });
      else setP({ ...saved, uses_templates: !!saved.uses_templates, allow_upload: !!saved.allow_upload, active: !!saved.active, featured: !!saved.featured });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!window.confirm(`Delete "${p.name}" and its templates? Past orders keep their details. To just hide it, untick "Visible in store" instead.`)) return;
    await api(`/api/admin/products/${id}`, { method: 'DELETE' });
    notify('Product deleted');
    navigate('/admin/products');
  }

  return (
    <>
      <Link to="/admin/products" className="small">← Products</Link>
      <div className="row" style={{ margin: '10px 0 18px' }}>
        <h1 style={{ margin: 0 }}>{isNew ? 'New product' : p.name}</h1>
        <div className="spacer" />
        {!isNew && <Link to={`/products/${p.slug}`} className="btn btn-outline btn-sm"><Icon name="eye" size={16} /> View in store</Link>}
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save product'}</button>
      </div>
      <ErrorBox error={error} />
      <div className="grid admin-cols">
        <div className="stack">
          <div className="card card-pad stack">
            <h3>Details</h3>
            <div className="grid g2" style={{ gap: 12 }}>
              <Field label="Product name *"><input className="input" value={p.name} onChange={(e) => set('name', e.target.value)} /></Field>
              <Field label="URL name" hint="Leave blank to create from the name"><input className="input" value={p.slug} onChange={(e) => set('slug', e.target.value)} /></Field>
              <Field label="Product category" hint={<Link to="/admin/categories">Manage categories</Link>}>
                <TreeSelect nodes={tax.filter((n) => n.kind === 'category')} value={p.category_id} onChange={(v) => set('category_id', v)} empty="No category" />
              </Field>
              <Field label="HSN code (for invoice)"><input className="input" value={p.hsn || ''} onChange={(e) => set('hsn', e.target.value)} /></Field>
            </div>
            <Field label="Short line (shown on product cards)"><input className="input" value={p.short} onChange={(e) => set('short', e.target.value)} /></Field>
            <Field label="Full description"><textarea className="input" value={p.description} onChange={(e) => set('description', e.target.value)} /></Field>
          </div>

          <div className="card card-pad">
            <h3>Photos</h3>
            <ImagesEditor images={p.images} onChange={(v) => set('images', v)} />
          </div>

          <div className="card card-pad">
            <h3>Rate card — quantity slabs</h3>
            <p className="small muted" style={{ marginTop: 0 }}>Price per piece from each quantity upward. Below the first slab, the first slab's rate applies.</p>
            {p.slabs.map((s, i) => (
              <div key={i} className="edit-row" style={{ gridTemplateColumns: '1fr 1fr auto' }}>
                <Field label={i === 0 ? 'From quantity' : null}><input className="input" type="number" min="1" value={s.min_qty} onChange={(e) => setSlab(i, 'min_qty', e.target.value)} /></Field>
                <Field label={i === 0 ? 'Price per piece (₹)' : null}><input className="input" type="number" min="0" step="0.01" value={s.price} onChange={(e) => setSlab(i, 'price', e.target.value)} /></Field>
                <button className="btn btn-outline btn-sm" style={{ alignSelf: 'end' }} onClick={() => set('slabs', p.slabs.filter((_, j) => j !== i))} disabled={p.slabs.length === 1}><Icon name="trash" size={16} /></button>
              </div>
            ))}
            <button className="btn btn-soft btn-sm" onClick={() => set('slabs', [...p.slabs, { min_qty: (Number(p.slabs.at(-1)?.min_qty) || 100) * 2, price: p.slabs.at(-1)?.price || 0 }])}><Icon name="plus" size={16} /> Add slab</button>
          </div>

          <div className="card card-pad">
            <h3>Options</h3>
            <p className="small muted" style={{ marginTop: 0 }}>e.g. Pocket, Spine, Clip, Lamination. Each choice adds its price per piece. The first choice is the default.</p>
            {p.options.map((o, oi) => (
              <div key={oi} className="info-box" style={{ marginBottom: 12 }}>
                <div className="row">
                  <input className="input" style={{ maxWidth: 260, fontWeight: 600 }} value={o.label} placeholder="Option name, e.g. Pocket" onChange={(e) => setOpt(oi, { label: e.target.value })} />
                  <div className="spacer" />
                  <button className="link-btn small" style={{ color: 'var(--red)' }} onClick={() => set('options', p.options.filter((_, j) => j !== oi))}>Remove option</button>
                </div>
                <div style={{ marginTop: 10 }}>
                  {o.choices.map((c, ci) => (
                    <div key={ci} className="edit-row" style={{ gridTemplateColumns: '2fr 1fr auto' }}>
                      <input className="input" value={c.label} placeholder="Choice, e.g. Single pocket" onChange={(e) => setChoice(oi, ci, 'label', e.target.value)} />
                      <input className="input" type="number" step="0.01" value={c.price} placeholder="+₹ / pc" onChange={(e) => setChoice(oi, ci, 'price', e.target.value)} />
                      <button className="btn btn-outline btn-sm" onClick={() => setOpt(oi, { choices: o.choices.filter((_, j) => j !== ci) })} disabled={o.choices.length === 1}><Icon name="trash" size={14} /></button>
                    </div>
                  ))}
                  <button className="link-btn small" onClick={() => setOpt(oi, { choices: [...o.choices, { label: '', price: 0 }] })}>+ Add choice</button>
                </div>
              </div>
            ))}
            <button className="btn btn-soft btn-sm" onClick={() => set('options', [...p.options, { key: '', label: '', choices: [{ label: '', price: 0 }] }])}><Icon name="plus" size={16} /> Add option</button>
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad stack">
            <h3>Professions</h3>
            <p className="tiny muted" style={{ margin: 0 }}>Who is this product for? Leave all unticked if it suits every profession. Ticking a main profession (e.g. Medical) covers all its sub-professions.</p>
            <div className="prof-checks">
              {treeOf(tax.filter((n) => n.kind === 'profession')).map(({ node, children }) => (
                <div key={node.id}>
                  {[node, ...children].map((n) => (
                    <label key={n.id} className="switch" style={{ paddingLeft: n.parent_id ? 22 : 0 }}>
                      <input type="checkbox" checked={(p.profession_ids || []).includes(n.id)}
                        onChange={(e) => set('profession_ids', e.target.checked ? [...(p.profession_ids || []), n.id] : (p.profession_ids || []).filter((x) => x !== n.id))} />
                      {n.name}
                    </label>
                  ))}
                </div>
              ))}
            </div>
            <div className="tiny muted">{(p.profession_ids || []).length ? '' : 'Shown for every profession.'} <Link to="/admin/categories?tab=profession">Manage professions</Link></div>
          </div>
          <div className="card card-pad stack">
            <h3>Settings</h3>
            <label className="switch"><input type="checkbox" checked={p.active} onChange={(e) => set('active', e.target.checked)} /> Visible in store</label>
            <label className="switch"><input type="checkbox" checked={p.featured} onChange={(e) => set('featured', e.target.checked)} /> Show in "Best-Selling Products" on home page</label>
            <label className="switch"><input type="checkbox" checked={p.uses_templates} onChange={(e) => set('uses_templates', e.target.checked)} /> Customers can choose a template</label>
            <label className="switch"><input type="checkbox" checked={p.allow_upload} onChange={(e) => set('allow_upload', e.target.checked)} /> Customers can upload their own design</label>
            <Field label="Weight per piece (grams)" hint="Used to calculate shipping"><input className="input" type="number" min="0" value={p.weight_g} onChange={(e) => set('weight_g', e.target.value)} /></Field>
            <Field label="Sort order" hint="Lower numbers show first"><input className="input" type="number" value={p.sort} onChange={(e) => set('sort', e.target.value)} /></Field>
          </div>
          {p.uses_templates && !isNew && <Link to="/admin/templates" className="btn btn-outline">Manage templates for this product →</Link>}
          {!isNew && <button className="btn btn-danger btn-sm" onClick={remove}><Icon name="trash" size={16} /> Delete product</button>}
        </div>
      </div>
    </>
  );
}
