// Admin → Homepage: banners, product rows, best sellers. Changes show on the website and both apps.
import { useEffect, useState } from 'react';
import { api, uploadFile, assetUrl, APP_MODE } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field } from '../components/ui.jsx';
import { prepareImage } from '../lib/image.js';

const ROW_INFO = {
  design_feed: ['Designs for you', 'All uploaded designs in random order (new order on every visit), with profession filters.'],
  bestsellers: ['Best Sellers', 'Products you pick below (or the ones ticked "Featured").'],
  professions: ['Shop by Profession', 'Your main professions from Admin → Categories.'],
  recent: ['Recently Viewed', 'Products this customer opened before. Hidden until they view something.'],
  categories: ['Category rows', 'One row for each main product category, in the order set in Admin → Categories.'],
  new_designs: ['New Designs', 'Latest templates — ones tagged "New" come first.'],
};

const move = (list, i, d) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const n = [...list];
  [n[i], n[j]] = [n[j], n[i]];
  return n;
};

function PicButton({ label, onDone, setError }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}>
      <Icon name="upload" size={15} /> {busy ? 'Uploading…' : label}
      <input type="file" hidden accept="image/*" disabled={busy} onChange={async (e) => {
        const f = e.target.files[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true);
        setError('');
        try {
          const r = await uploadFile(await prepareImage(f, { maxSide: 2400, quality: 0.88 }), 'image');
          onDone(r.url);
        } catch (err) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }} />
    </label>
  );
}

export function HomepageAdmin() {
  const { notify, reloadConfig } = useStore();
  const [h, setH] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pick, setPick] = useState('');

  useEffect(() => {
    api('/api/admin/settings').then((s) => {
      const hp = s.homepage || { banners: [], rows: [], bestseller_ids: [], hidden_categories: [] };
      if (!hp.rows.some((r) => r.key === 'design_feed')) hp.rows = [{ key: 'design_feed', title: 'Designs for you', active: true }, ...hp.rows];
      setH(hp);
    });
    api('/api/catalog').then(setCatalog).catch(() => {});
  }, []);
  if (!h || !catalog) return <Spinner />;

  const upd = (k, v) => { setH((x) => ({ ...x, [k]: v })); setDirty(true); };
  const setBanner = (i, k, v) => upd('banners', h.banners.map((b, j) => (j === i ? { ...b, [k]: v } : b)));
  const setRow = (i, k, v) => upd('rows', h.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const byId = Object.fromEntries(catalog.products.map((p) => [p.id, p]));
  const bestIds = h.bestseller_ids || [];
  const topCats = catalog.categories.filter((c) => !c.parent_id);
  const hidden = new Set(h.hidden_categories || []);

  const links = [
    ['/products', 'All products'], ['/templates', 'All designs'], ['/shop?first=category', 'Shop by category'], ['/shop?first=profession', 'Shop by profession'],
    ...topCats.map((c) => [`/shop?first=category&cat=${c.id}`, `Category: ${c.name}`]),
    ...catalog.professions.filter((c) => !c.parent_id).map((c) => [`/shop?first=profession&prof=${c.id}`, `Profession: ${c.name}`]),
    ...catalog.products.map((p) => [`/products/${p.slug}`, `Product: ${p.name}`]),
  ];

  async function save() {
    setBusy(true);
    setError('');
    try {
      const s = await api('/api/admin/settings', { method: 'PUT', body: { homepage: h } });
      setH(s.homepage);
      setDirty(false);
      reloadConfig?.();
      notify('Homepage saved — refresh the website or app to see it');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="row" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0 }}>Homepage</h1>
        <div className="spacer" />
        {APP_MODE !== 'admin' && <a href="/" target="_blank" rel="noreferrer" className="btn btn-outline btn-sm"><Icon name="eye" size={15} /> View store</a>}
        <button className="btn btn-primary" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}</button>
      </div>
      <ErrorBox error={error} />

      <div className="card card-pad stack" style={{ marginBottom: 18 }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>Banners</h3>
          <div className="spacer" />
          <PicButton label="Add banner" setError={setError} onDone={(url) => upd('banners', [...h.banners, { image: url, mobile_image: '', title: '', link: '/products', active: true }])} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          Computer picture: <b>1600 × 500 px</b>. Phone picture (optional): <b>1080 × 600 px</b> — if you skip it, the computer picture is used on phones too.
          Banners change every 5 seconds. Up to 10.
        </p>
        {h.banners.length === 0 && <div className="empty small">No banners — the home page starts straight with the products.</div>}
        {h.banners.map((b, i) => (
          <div key={i} className={`hp-banner ${b.active === false ? 'off' : ''}`}>
            <div className="hp-banner-pics">
              <div><img src={assetUrl(b.image)} alt="" /><span className="tiny muted">Computer</span></div>
              <div className="hp-mob">{b.mobile_image ? <img src={assetUrl(b.mobile_image)} alt="" /> : <span className="tiny muted center">Same as computer</span>}<span className="tiny muted">Phone</span></div>
            </div>
            <div className="hp-banner-fields">
              <Field label="Title (for search engines and screen readers)">
                <input className="input" value={b.title || ''} maxLength={120} onChange={(e) => setBanner(i, 'title', e.target.value)} />
              </Field>
              <Field label="Opens when tapped" hint="Pick from the list or type a page like /products/doctor-file-covers">
                <input className="input" list="hp-links" value={b.link || ''} onChange={(e) => setBanner(i, 'link', e.target.value)} />
              </Field>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <label className="switch"><input type="checkbox" checked={b.active !== false} onChange={(e) => setBanner(i, 'active', e.target.checked)} /> Show</label>
                <div className="spacer" />
                <PicButton label="Computer picture" setError={setError} onDone={(url) => setBanner(i, 'image', url)} />
                <PicButton label="Phone picture" setError={setError} onDone={(url) => setBanner(i, 'mobile_image', url)} />
                {b.mobile_image && <button className="btn btn-outline btn-sm" onClick={() => setBanner(i, 'mobile_image', '')}>Remove phone picture</button>}
                <button className="icon-btn-sm" disabled={i === 0} onClick={() => upd('banners', move(h.banners, i, -1))} title="Move up"><Icon name="up" size={16} /></button>
                <button className="icon-btn-sm" disabled={i === h.banners.length - 1} onClick={() => upd('banners', move(h.banners, i, 1))} title="Move down"><Icon name="down" size={16} /></button>
                <button className="icon-btn-sm danger" onClick={() => window.confirm('Remove this banner?') && upd('banners', h.banners.filter((_, j) => j !== i))} title="Remove"><Icon name="trash" size={16} /></button>
              </div>
            </div>
          </div>
        ))}
        <datalist id="hp-links">{links.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>
      </div>

      <div className="admin-cols">
        <div className="card card-pad stack">
          <h3 style={{ margin: 0 }}>Product rows (in this order)</h3>
          {h.rows.map((r, i) => (
            <div key={r.key} className={`hp-row ${r.active === false ? 'off' : ''}`}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {r.key === 'categories' ? <b>{ROW_INFO.categories[0]}</b> : (
                  <input className="input" value={r.title || ''} placeholder={ROW_INFO[r.key]?.[0]} maxLength={80} onChange={(e) => setRow(i, 'title', e.target.value)} />
                )}
                <div className="tiny muted" style={{ marginTop: 4 }}>{ROW_INFO[r.key]?.[1]}</div>
              </div>
              <label className="switch"><input type="checkbox" checked={r.active !== false} onChange={(e) => setRow(i, 'active', e.target.checked)} /> Show</label>
              <button className="icon-btn-sm" disabled={i === 0} onClick={() => upd('rows', move(h.rows, i, -1))} title="Move up"><Icon name="up" size={16} /></button>
              <button className="icon-btn-sm" disabled={i === h.rows.length - 1} onClick={() => upd('rows', move(h.rows, i, 1))} title="Move down"><Icon name="down" size={16} /></button>
            </div>
          ))}
          <div>
            <div className="small" style={{ fontWeight: 600, margin: '6px 0' }}>Category rows to show</div>
            <div className="chips">
              {topCats.map((c) => (
                <label key={c.id} className={`chip ${hidden.has(c.id) ? '' : 'active'}`} style={{ cursor: 'pointer' }}>
                  <input type="checkbox" hidden checked={!hidden.has(c.id)} onChange={(e) => upd('hidden_categories', e.target.checked ? [...hidden].filter((x) => x !== c.id) : [...hidden, c.id])} />
                  {hidden.has(c.id) ? '' : '✓ '}{c.name}
                </label>
              ))}
            </div>
          </div>
          <hr />
          <label className="switch">
            <input type="checkbox" checked={!!h.show_choice_buttons} onChange={(e) => upd('show_choice_buttons', e.target.checked)} />
            Show the old "Shop by Category / Shop by Profession" buttons (under the banner)
          </label>
        </div>

        <div className="card card-pad stack">
          <h3 style={{ margin: 0 }}>Best Sellers</h3>
          <p className="small muted" style={{ margin: 0 }}>
            {bestIds.length ? 'These products show in Best Sellers with a "Bestseller" badge.' : 'None picked — products ticked "Featured" in Admin → Products are used.'}
          </p>
          {bestIds.map((id, i) => (
            <div key={id} className="hp-row">
              <span style={{ flex: 1, minWidth: 0 }}>{byId[id]?.name || `Product #${id} (not active)`}</span>
              <button className="icon-btn-sm" disabled={i === 0} onClick={() => upd('bestseller_ids', move(bestIds, i, -1))} title="Move up"><Icon name="up" size={16} /></button>
              <button className="icon-btn-sm" disabled={i === bestIds.length - 1} onClick={() => upd('bestseller_ids', move(bestIds, i, 1))} title="Move down"><Icon name="down" size={16} /></button>
              <button className="icon-btn-sm danger" onClick={() => upd('bestseller_ids', bestIds.filter((x) => x !== id))} title="Remove"><Icon name="x" size={16} /></button>
            </div>
          ))}
          <div className="row" style={{ gap: 8 }}>
            <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
              <option value="">Add a product…</option>
              {catalog.products.filter((p) => !bestIds.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="btn btn-outline btn-sm" disabled={!pick} onClick={() => { upd('bestseller_ids', [...bestIds, Number(pick)]); setPick(''); }}>Add</button>
          </div>
        </div>
      </div>
      {dirty && (
        <div className="hp-savebar">
          <span>You have unsaved changes</span>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      )}
    </>
  );
}

export function ReviewsAdmin() {
  const { notify } = useStore();
  const [list, setList] = useState(null);
  const load = () => api('/api/admin/reviews').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  if (!list) return <Spinner />;
  const act = async (r, what) => {
    if (what === 'delete') {
      if (!window.confirm('Delete this review for good?')) return;
      await api(`/api/admin/reviews/${r.id}`, { method: 'DELETE' });
    } else await api(`/api/admin/reviews/${r.id}`, { method: 'PUT', body: { hidden: what === 'hide' } });
    notify(what === 'delete' ? 'Review deleted' : what === 'hide' ? 'Review hidden from the store' : 'Review shown again');
    load();
  };
  return (
    <>
      <h1>Reviews</h1>
      <p className="muted small">Customers can rate products only after their order is marked <b>Delivered</b>. Star ratings show on the store only when real reviews exist. Hide a review to remove it from the store without deleting it.</p>
      {list.length === 0 ? <div className="card card-pad empty">No reviews yet.</div> : (
        <div className="stack">
          {list.map((r) => (
            <div key={r.id} className={`card card-pad rv-admin ${r.hidden ? 'off' : ''}`}>
              <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <span className={`rv-pill r${r.rating}`}>{r.rating} ★</span>
                <b>{r.product_name}</b>
                <span className="small muted">by {r.name} ({r.user_email}) · order {r.order_no}</span>
                {r.hidden ? <span className="status s-cancelled">Hidden</span> : null}
                <div className="spacer" />
                <button className="btn btn-outline btn-sm" onClick={() => act(r, r.hidden ? 'show' : 'hide')}>{r.hidden ? 'Show' : 'Hide'}</button>
                <button className="btn btn-danger btn-sm" onClick={() => act(r, 'delete')}>Delete</button>
              </div>
              {r.comment && <p style={{ margin: '10px 0 0' }}>{r.comment}</p>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
