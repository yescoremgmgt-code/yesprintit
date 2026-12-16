// Template portal — admins and designers.
// Designers' uploads wait for approval; admins approve/reject and reorder. Professions are managed in Admin → Categories.
import { useEffect, useMemo, useState } from 'react';
import { api, uploadFile, assetUrl } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field, Thumb, Modal } from '../components/ui.jsx';
import { ImagesEditor } from './Catalog.jsx';
import { prepareImage, nameFromFile, isTouchDevice } from '../lib/image.js';
import { fmtDate, fmtSize } from '../lib/format.js';
import { TreeSelect } from './Categories.jsx';
import { Link } from '../lib/router.jsx';

const MAX_BULK = 50;
const TAGS = [['popular', 'Popular'], ['new', 'New']];
const STATUS = { approved: ['Live', 's-delivered'], pending: ['Waiting for approval', 's-proof_sent'], rejected: ['Needs changes', 's-changes_requested'] };

export function TemplatesAdmin() {
  const { user, notify } = useStore();
  const isAdmin = user.role === 'admin';
  const [items, setItems] = useState(null);
  const [products, setProducts] = useState([]);
  const [professions, setProfessions] = useState([]);
  const [view, setView] = useState(isAdmin ? 'all' : 'mine');
  const [q, setQ] = useState('');
  const [productId, setProductId] = useState('');
  const [profFilter, setProfFilter] = useState(null);
  const [edit, setEdit] = useState(null);
  const [modal, setModal] = useState(null); // 'bulk' | 'reorder'
  const [rejecting, setRejecting] = useState(null);

  const load = () => api('/api/admin/templates').then(setItems);
  const loadProfessions = () => api('/api/admin/taxonomy').then((all) => setProfessions(all.filter((n) => n.kind === 'profession')));
  useEffect(() => {
    load();
    loadProfessions();
    api('/api/products').then((ps) => setProducts(ps.filter((p) => p.uses_templates)));
  }, []);

  const counts = useMemo(() => {
    const c = { all: 0, mine: 0, pending: 0, approved: 0, rejected: 0, hidden: 0 };
    for (const t of items || []) {
      c.all++;
      if (t.uploaded_by === user.id) c.mine++;
      c[t.status]++;
      if (!t.active) c.hidden++;
    }
    return c;
  }, [items]);

  if (!items) return <Spinner />;

  const shown = items.filter((t) => {
    if (view === 'mine' && t.uploaded_by !== user.id) return false;
    if (view === 'hidden' ? t.active : ['pending', 'approved', 'rejected'].includes(view) && t.status !== view) return false;
    if (productId && String(t.product_id) !== productId) return false;
    if (profFilter && t.profession_id !== profFilter && professions.find((n) => n.id === t.profession_id)?.parent_id !== profFilter) return false;
    if (q && !`${t.name} ${t.industry} ${t.product_name}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const canEdit = (t) => isAdmin || (t.uploaded_by === user.id && t.status !== 'approved');

  async function review(t, action, note) {
    try {
      await api(`/api/admin/templates/${t.id}/review`, { method: 'POST', body: { action, note } });
      notify(action === 'approve' ? 'Template is live' : 'Sent back to the designer');
      setRejecting(null);
      load();
    } catch (e) {
      notify(e.message);
    }
  }
  async function approveAll() {
    const pending = shown.filter((t) => t.status === 'pending');
    if (!pending.length || !window.confirm(`Approve ${pending.length} template(s) and make them live?`)) return;
    for (const t of pending) await api(`/api/admin/templates/${t.id}/review`, { method: 'POST', body: { action: 'approve' } });
    notify(`${pending.length} templates are live`);
    load();
  }
  async function remove(t) {
    if (!window.confirm(`Delete template "${t.name}"?`)) return;
    try {
      await api(`/api/admin/templates/${t.id}`, { method: 'DELETE' });
      load();
    } catch (e) {
      notify(e.message);
    }
  }

  const views = [
    ...(isAdmin ? [['all', 'All']] : []),
    ['mine', 'My uploads'],
    ['pending', 'Waiting for approval'],
    ['approved', 'Live'],
    ['rejected', 'Needs changes'],
    ...(isAdmin ? [['hidden', 'Hidden']] : []),
  ];

  return (
    <>
      <div className="row" style={{ marginBottom: 6 }}>
        <h1 style={{ margin: 0 }}>Templates</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => setModal('bulk')}><Icon name="upload" size={18} /> Bulk upload</button>
        <button className="btn btn-soft" onClick={() => setEdit({ product_id: products[0]?.id, name: '', profession_id: null, images: [], image_labels: [], tags: [], active: true })}>
          <Icon name="plus" size={18} /> Add one
        </button>
        {isAdmin && <button className="btn btn-outline btn-sm" onClick={() => setModal('reorder')}>Reorder</button>}
        {isAdmin && <Link to="/admin/categories?tab=profession" className="btn btn-outline btn-sm">Professions</Link>}
      </div>
      <p className="muted small" style={{ marginTop: 4 }}>
        {isAdmin
          ? 'Templates from designers wait here for your approval before customers can see them.'
          : 'Your uploads go to an admin for approval. Once approved they appear in the store and app.'}
      </p>

      <div className="chips" style={{ marginBottom: 12 }}>
        {views.map(([k, label]) => (
          <button key={k} className={`chip ${view === k ? 'active' : ''}`} onClick={() => setView(k)}>
            {label} <span className="tiny" style={{ opacity: 0.75 }}>({counts[k] ?? 0})</span>
          </button>
        ))}
      </div>
      <div className="row" style={{ marginBottom: 18 }}>
        <div className="search" style={{ flex: '1 1 220px' }}>
          <Icon name="search" size={18} />
          <input className="input" placeholder="Search templates" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" style={{ flex: '1 1 160px', width: 'auto' }} value={productId} onChange={(e) => setProductId(e.target.value)}>
          <option value="">All products</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div style={{ flex: '1 1 160px' }}><TreeSelect nodes={professions} value={profFilter} onChange={setProfFilter} empty="All professions" /></div>
        {isAdmin && view === 'pending' && shown.length > 0 && (
          <button className="btn btn-primary btn-sm" onClick={approveAll}><Icon name="check" size={16} /> Approve all shown</button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="card empty">No templates here.</div>
      ) : (
        <div className="grid tpl-admin-grid">
          {shown.map((t) => (
            <div key={t.id} className="card" style={{ overflow: 'hidden', opacity: t.active ? 1 : 0.6 }}>
              <Thumb src={t.images?.[0]} name={t.name} category="File Covers" style={{ aspectRatio: '16/10' }}>
                <span className="tpl-badges">
                  {t.status !== 'approved' && <span className={`status ${STATUS[t.status][1]}`}>{STATUS[t.status][0]}</span>}
                  {!t.active && <span className="status s-cancelled">Hidden</span>}
                  {(t.tags || []).map((g) => <span key={g} className={`tag-badge tag-${g}`}>{g === 'popular' ? '★ Popular' : 'New'}</span>)}
                </span>
                {t.images?.length > 1 && <span className="photo-count">{t.images.length} photos</span>}
              </Thumb>
              <div style={{ padding: 14 }}>
                <b className="small" style={{ color: 'var(--ink)' }}>{t.name}</b>
                <div className="tiny muted">{t.industry || '—'} · {t.product_name}</div>
                <div className="tiny muted">by {t.uploader_name || 'Admin'} · {fmtDate(t.created_at).split(',').slice(0, 2).join(',')}</div>
                {t.status === 'rejected' && t.review_note && <div className="warn-box tiny" style={{ marginTop: 8, padding: '6px 10px' }}><b>Fix:</b> {t.review_note}</div>}
                <div className="row" style={{ marginTop: 10, gap: 6 }}>
                  {isAdmin && t.status === 'pending' && (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => review(t, 'approve')}><Icon name="check" size={14} /> Approve</button>
                      <button className="btn btn-outline btn-sm" onClick={() => setRejecting({ t, note: '' })}>Reject</button>
                    </>
                  )}
                  {canEdit(t) && <button className="btn btn-soft btn-sm" onClick={() => setEdit({ ...t, active: !!t.active, image_labels: t.image_labels || [], tags: t.tags || [] })}>Edit</button>}
                  {canEdit(t) && <button className="btn btn-outline btn-sm" onClick={() => remove(t)} aria-label="Delete"><Icon name="trash" size={14} /></button>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {edit && <TemplateForm value={edit} products={products} professions={professions} isAdmin={isAdmin} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      {modal === 'bulk' && <BulkUpload products={products} professions={professions} isAdmin={isAdmin} onClose={() => setModal(null)} onDone={() => { setModal(null); load(); }} />}
      {modal === 'reorder' && <Reorder products={products} templates={items} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {rejecting && (
        <Modal onClose={() => setRejecting(null)}>
          <div className="card-pad stack">
            <h3>Send back to designer</h3>
            <p className="small muted" style={{ margin: 0 }}>“{rejecting.t.name}” — tell {rejecting.t.uploader_name || 'the designer'} what to fix.</p>
            <textarea className="input" autoFocus value={rejecting.note} onChange={(e) => setRejecting({ ...rejecting, note: e.target.value })} placeholder="e.g. Logo is blurry, use the high-resolution file" />
            <div className="row"><button className="btn btn-primary" onClick={() => review(rejecting.t, 'reject', rejecting.note)}>Send back</button><button className="btn btn-outline" onClick={() => setRejecting(null)}>Cancel</button></div>
          </div>
        </Modal>
      )}
    </>
  );
}

function TemplateForm({ value, products, professions, isAdmin, onClose, onSaved }) {
  const { notify } = useStore();
  const [t, setT] = useState(value);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setT((x) => ({ ...x, [k]: v }));

  async function save(approve) {
    setError('');
    if (!t.images.length) return setError('Add at least one photo');
    if (!t.profession_id) return setError('Choose the profession');
    setBusy(true);
    try {
      const saved = await api(t.id ? `/api/admin/templates/${t.id}` : '/api/admin/templates', { method: t.id ? 'PUT' : 'POST', body: t });
      if (approve) await api(`/api/admin/templates/${saved.id}/review`, { method: 'POST', body: { action: 'approve' } });
      notify(isAdmin ? 'Template saved' : 'Saved — sent for approval');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onClose}>
      <div className="card-pad stack">
        <h3>{t.id ? 'Edit template' : 'New template'}</h3>
        {t.status === 'rejected' && t.review_note && <div className="warn-box small"><b>Admin's note:</b> {t.review_note}</div>}
        <div className="grid g2" style={{ gap: 12 }}>
          <Field label="Product">
            <select className="input" value={t.product_id} onChange={(e) => set('product_id', Number(e.target.value))}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Profession">
            <TreeSelect nodes={professions} value={t.profession_id} onChange={(v) => set('profession_id', v)} empty="Choose profession" />
          </Field>
        </div>
        <Field label="Template name"><input className="input" value={t.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Dental File Cover – Gold Smile" /></Field>
        <Field label="Photos — label each side" hint="Add front, back and inside photos so customers see the whole cover.">
          <ImagesEditor images={t.images} onChange={(v) => set('images', v)} labels={t.image_labels} onLabelsChange={(v) => set('image_labels', v)} />
        </Field>
        <div className="row">
          {TAGS.map(([k, label]) => (
            <label key={k} className="switch">
              <input type="checkbox" checked={t.tags.includes(k)} onChange={(e) => set('tags', e.target.checked ? [...t.tags, k] : t.tags.filter((x) => x !== k))} /> {label}
            </label>
          ))}
          <label className="switch"><input type="checkbox" checked={t.active} onChange={(e) => set('active', e.target.checked)} /> Visible in store</label>
        </div>
        <ErrorBox error={error} />
        <div className="row">
          <button className="btn btn-primary" disabled={busy} onClick={() => save(false)}>{busy ? 'Saving…' : isAdmin ? 'Save' : 'Save & send for approval'}</button>
          {isAdmin && t.status === 'pending' && <button className="btn btn-soft" disabled={busy} onClick={() => save(true)}><Icon name="check" size={16} /> Save & approve</button>}
          <button className="btn btn-outline" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Modal>
  );
}

function BulkUpload({ products, professions, isAdmin, onClose, onDone }) {
  const { notify } = useStore();
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [professionId, setProfessionId] = useState(null);
  const [tags, setTags] = useState([]);
  const [active, setActive] = useState(true);
  const [rows, setRows] = useState([]); // {key, file, preview, name, state: ready|uploading|done|error, url, error}
  const [warn, setWarn] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  useEffect(() => () => rows.forEach((r) => URL.revokeObjectURL(r.preview)), []);

  function addFiles(list) {
    setWarn('');
    const files = [...list].filter((f) => f.type.startsWith('image/'));
    const room = MAX_BULK - rows.length;
    if (files.length > room) setWarn(`Up to ${MAX_BULK} at a time — ${files.length - room} photo(s) were left out. Upload them in the next batch.`);
    const add = files.slice(0, Math.max(0, room)).map((f) => ({ key: f.name + f.size + Math.random(), file: f, preview: URL.createObjectURL(f), name: nameFromFile(f.name), state: 'ready' }));
    setRows((r) => [...r, ...add]);
  }
  const update = (key, patch) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function start() {
    setError('');
    if (!productId) return setError('Choose the product');
    if (!professionId) return setError('Choose the profession');
    if (!rows.length) return setError('Add photos first');
    setBusy(true);
    setDoneCount(0);
    // 1) upload photos, 3 at a time
    const queue = rows.filter((r) => r.state !== 'done');
    const results = new Map(rows.filter((r) => r.state === 'done').map((r) => [r.key, r.url]));
    let i = 0;
    const worker = async () => {
      while (i < queue.length) {
        const row = queue[i++];
        update(row.key, { state: 'uploading' });
        try {
          const up = await uploadFile(await prepareImage(row.file), 'image');
          results.set(row.key, up.url);
          update(row.key, { state: 'done', url: up.url });
        } catch (e) {
          update(row.key, { state: 'error', error: e.message });
        }
        setDoneCount((n) => n + 1);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    // 2) create the templates in one go
    const ready = rows.filter((r) => results.has(r.key));
    if (!ready.length) {
      setBusy(false);
      return setError('No photos could be uploaded. Check your connection and try again.');
    }
    try {
      const res = await api('/api/admin/templates/bulk', {
        method: 'POST',
        body: { product_id: Number(productId), profession_id: professionId, tags, active, items: ready.map((r) => ({ name: r.name.trim() || 'Template', images: [results.get(r.key)], image_labels: ['Front'] })) },
      });
      const failed = rows.length - ready.length;
      notify(`${res.added} templates added${res.status === 'pending' ? ' — waiting for approval' : ''}${failed ? ` · ${failed} failed` : ''}`);
      if (failed) {
        // keep only failed rows so they can be retried
        setRows((r) => r.filter((x) => !results.has(x.key)));
        setBusy(false);
        setError(`${failed} photo(s) failed to upload. Press "Upload" again to retry them.`);
      } else onDone();
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
  }

  const uploading = busy ? `Uploading ${Math.min(doneCount + 1, rows.length)} of ${rows.length}…` : null;

  return (
    <Modal onClose={() => !busy && onClose()}>
      <div className="card-pad stack">
        <h3>Bulk upload templates</h3>
        <p className="small muted" style={{ margin: 0 }}>
          Choose up to {MAX_BULK} design photos. Each photo becomes one template, named from its file name (you can edit names below).
          Add back/inside photos later with <b>Edit</b>.{!isAdmin && ' They will go to an admin for approval.'}
        </p>
        <div className="grid g2" style={{ gap: 12 }}>
          <Field label="Product *">
            <select className="input" value={productId} onChange={(e) => setProductId(e.target.value)} disabled={busy}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Profession *">
            <TreeSelect nodes={professions} value={professionId} onChange={setProfessionId} empty="Choose profession" disabled={busy} />
          </Field>
        </div>
        <div className="row">
          {TAGS.map(([k, label]) => (
            <label key={k} className="switch"><input type="checkbox" disabled={busy} checked={tags.includes(k)} onChange={(e) => setTags(e.target.checked ? [...tags, k] : tags.filter((x) => x !== k))} /> Mark all as {label}</label>
          ))}
          <label className="switch"><input type="checkbox" disabled={busy} checked={active} onChange={(e) => setActive(e.target.checked)} /> Visible in store</label>
        </div>

        {!busy && rows.length < MAX_BULK && (
          <div className="row">
            <label className="dropzone" style={{ flex: 1, padding: 18 }}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
              <Icon name="upload" size={24} style={{ color: 'var(--brand)' }} />
              <div style={{ fontWeight: 600, color: 'var(--ink)', marginTop: 6 }}>{isTouchDevice() ? 'Choose photos from gallery' : 'Choose photos or drag them here'}</div>
              <div className="tiny muted">{rows.length} of {MAX_BULK} selected · big photos are shrunk automatically</div>
              <input type="file" hidden multiple accept="image/*" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
            </label>
            {isTouchDevice() && (
              <label className="dropzone" style={{ flex: '0 0 120px', padding: 18 }}>
                <Icon name="camera" size={24} style={{ color: 'var(--brand)' }} />
                <div style={{ fontWeight: 600, color: 'var(--ink)', marginTop: 6 }}>Camera</div>
                <input type="file" hidden accept="image/*" capture="environment" onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
              </label>
            )}
          </div>
        )}
        {warn && <div className="warn-box small">{warn}</div>}

        {rows.length > 0 && (
          <div className="bulk-list">
            {rows.map((r, idx) => (
              <div key={r.key} className="bulk-row">
                <img src={r.preview} alt="" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <input className="input" value={r.name} disabled={busy} onChange={(e) => update(r.key, { name: e.target.value })} />
                  <div className="tiny" style={{ marginTop: 3, color: r.state === 'error' ? 'var(--red)' : r.state === 'done' ? 'var(--green-600)' : 'var(--muted)' }}>
                    {idx + 1}. {r.state === 'ready' ? fmtSize(r.file.size) : r.state === 'uploading' ? 'Uploading…' : r.state === 'done' ? 'Uploaded ✓' : r.error}
                  </div>
                </div>
                {!busy && <button className="btn btn-outline btn-sm" onClick={() => { URL.revokeObjectURL(r.preview); setRows((x) => x.filter((y) => y.key !== r.key)); }} aria-label="Remove"><Icon name="x" size={14} /></button>}
              </div>
            ))}
          </div>
        )}

        {busy && <div className="progress"><div style={{ width: `${Math.round((doneCount / Math.max(1, rows.length)) * 100)}%` }} /></div>}
        <ErrorBox error={error} />
        <div className="row">
          <button className="btn btn-primary" disabled={busy || !rows.length} onClick={start}>
            {uploading || `Upload ${rows.length || ''} template${rows.length === 1 ? '' : 's'}`}
          </button>
          {!busy && rows.length > 0 && <button className="btn btn-outline" onClick={() => { rows.forEach((r) => URL.revokeObjectURL(r.preview)); setRows([]); }}>Clear</button>}
          {!busy && <button className="btn btn-outline" onClick={onClose}>Cancel</button>}
        </div>
      </div>
    </Modal>
  );
}

function Reorder({ products, templates, onClose, onSaved }) {
  const [productId, setProductId] = useState(String(products[0]?.id || ''));
  const [order, setOrder] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    setOrder(templates.filter((t) => String(t.product_id) === productId).map((t) => t.id));
  }, [productId]);
  const byId = Object.fromEntries(templates.map((t) => [t.id, t]));
  const move = (i, to) => setOrder((o) => {
    const x = [...o];
    const [item] = x.splice(i, 1);
    x.splice(Math.max(0, Math.min(x.length, to)), 0, item);
    return x;
  });
  async function save() {
    try {
      await api('/api/admin/templates/reorder', { method: 'POST', body: { ids: order } });
      onSaved();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal onClose={onClose}>
      <div className="card-pad stack">
        <h3>Reorder templates</h3>
        <p className="small muted" style={{ margin: 0 }}>Templates at the top show first on the product page and in the Template Studio.</p>
        <select className="input" value={productId} onChange={(e) => setProductId(e.target.value)}>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="bulk-list">
          {order.map((id, i) => {
            const t = byId[id];
            return (
              <div key={id} className="bulk-row">
                <span className="tiny muted" style={{ width: 22, textAlign: 'right' }}>{i + 1}</span>
                {t.images?.[0] ? <img src={assetUrl(t.images[0])} alt="" /> : <Thumb name={t.name} category="File Covers" style={{ width: 56, height: 40, borderRadius: 8, flex: 'none' }} />}
                <div style={{ flex: 1, minWidth: 0 }} className="small">
                  <b>{t.name}</b>
                  <div className="tiny muted">{t.industry}{t.status !== 'approved' ? ` · ${STATUS[t.status][0]}` : ''}</div>
                </div>
                <button className="btn btn-outline btn-sm" onClick={() => move(i, 0)} title="Move to top" aria-label="Move to top">⤒</button>
                <button className="btn btn-outline btn-sm" onClick={() => move(i, i - 1)} aria-label="Up"><Icon name="up" size={14} /></button>
                <button className="btn btn-outline btn-sm" onClick={() => move(i, i + 1)} aria-label="Down"><Icon name="down" size={14} /></button>
              </div>
            );
          })}
          {!order.length && <div className="empty small">No templates for this product yet.</div>}
        </div>
        <ErrorBox error={error} />
        <div className="row"><button className="btn btn-primary" onClick={save} disabled={!order.length}>Save order</button><button className="btn btn-outline" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}
