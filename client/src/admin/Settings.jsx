import { useEffect, useState } from 'react';
import { api, uploadTo } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field } from '../components/ui.jsx';
import { inr, fmtDate, fmtSize } from '../lib/format.js';
import { shippingQuote } from '../../../shared/pricing.js';
import { DUE_LABEL } from '../../../shared/payplan.js';

export function SettingsAdmin() {
  const { notify } = useStore();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState({ pincode: '140603', kg: 5 });

  useEffect(() => {
    api('/api/admin/settings').then((x) => {
      if (!x.payment.stages?.length) {
        const adv = Number(x.payment.advance_percent ?? 50);
        x.payment.stages = [{ label: 'First payment (advance)', percent: adv, due: 'order' }, { label: 'Final payment', percent: 100 - adv, due: 'dispatch' }];
      }
      setS(x);
    });
  }, []);
  if (!s) return <Spinner />;

  const set = (group, k, v) => setS((x) => ({ ...x, [group]: { ...x[group], [k]: v } }));
  const setZone = (i, k, v) => set('shipping', 'zones', s.shipping.zones.map((z, j) => (j === i ? { ...z, [k]: v } : z)));

  async function save() {
    setBusy(true);
    setError('');
    try {
      const num = (v) => Number(v) || 0;
      const body = {
        business: { ...s.business, phones: String(s.business.phones).split(',').map((x) => x.trim()).filter(Boolean) },
        payment: { cod_limit: num(s.payment.cod_limit), advance_percent: num(s.payment.stages[0]?.percent), stages: s.payment.stages.map((x) => ({ ...x, percent: num(x.percent) })) },
        tax: { gst_percent: num(s.tax.gst_percent), prices_include_gst: !!s.tax.prices_include_gst, apply_on_shipping: !!s.tax.apply_on_shipping },
        design: { upload_charge: num(s.design.upload_charge) },
        shipping: {
          ...s.shipping,
          free_above: num(s.shipping.free_above),
          zones: s.shipping.zones.map((z) => ({
            ...z,
            id: z.id || z.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            prefixes: (Array.isArray(z.prefixes) ? z.prefixes : String(z.prefixes).split(',')).map((x) => String(x).trim()).filter(Boolean),
            base_weight_g: num(z.base_weight_g), base_rate: num(z.base_rate), step_g: num(z.step_g) || 500, step_rate: num(z.step_rate),
          })),
        },
      };
      setS(await api('/api/admin/settings', { method: 'PUT', body }));
      notify('Settings saved');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const zonesForTest = { ...s.shipping, zones: s.shipping.zones.map((z) => ({ ...z, prefixes: Array.isArray(z.prefixes) ? z.prefixes : String(z.prefixes).split(',').map((x) => x.trim()) })) };
  const testQuote = shippingQuote(test.pincode, Number(test.kg) * 1000, 0, zonesForTest);
  const b = s.business;

  return (
    <>
      <div className="row" style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>Settings</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save all settings'}</button>
      </div>
      <ErrorBox error={error} />
      <div className="grid g2" style={{ alignItems: 'start', marginTop: 12 }}>
        <div className="card card-pad stack">
          <h3>Payments</h3>
          <Field label="Cash on Delivery up to (₹)" hint="Orders with a total up to this amount can pay COD."><input className="input" type="number" value={s.payment.cod_limit} onChange={(e) => set('payment', 'cod_limit', e.target.value)} /></Field>
          <StagesEditor stages={s.payment.stages} onChange={(v) => set('payment', 'stages', v)} />
          <h3 style={{ marginTop: 10 }}>GST</h3>
          <Field label="GST %"><input className="input" type="number" value={s.tax.gst_percent} onChange={(e) => set('tax', 'gst_percent', e.target.value)} /></Field>
          <label className="switch"><input type="checkbox" checked={!!s.tax.prices_include_gst} onChange={(e) => set('tax', 'prices_include_gst', e.target.checked)} /> Product prices already include GST</label>
          <label className="switch"><input type="checkbox" checked={!!s.tax.apply_on_shipping} onChange={(e) => set('tax', 'apply_on_shipping', e.target.checked)} /> Charge GST on shipping too</label>
          <h3 style={{ marginTop: 10 }}>Own-design orders</h3>
          <Field label="Design handling charge per item (₹)" hint="Added when a customer uploads their own design. Set 0 for no charge."><input className="input" type="number" value={s.design.upload_charge} onChange={(e) => set('design', 'upload_charge', e.target.value)} /></Field>
        </div>

        <OnlinePaymentsCard initial={s.gateway} />

        <div className="card card-pad stack">
          <h3>Business details (website & invoices)</h3>
          <Field label="Brand name"><input className="input" value={b.name} onChange={(e) => set('business', 'name', e.target.value)} /></Field>
          <Field label="Legal name"><input className="input" value={b.legal_name} onChange={(e) => set('business', 'legal_name', e.target.value)} /></Field>
          <Field label="GSTIN" hint="Shown on invoices. Leave empty until ready."><input className="input" value={b.gstin} onChange={(e) => set('business', 'gstin', e.target.value.toUpperCase())} /></Field>
          <Field label="Address"><input className="input" value={b.address} onChange={(e) => set('business', 'address', e.target.value)} /></Field>
          <Field label="Phone numbers (comma separated)"><input className="input" value={Array.isArray(b.phones) ? b.phones.join(', ') : b.phones} onChange={(e) => set('business', 'phones', e.target.value)} /></Field>
          <Field label="WhatsApp number (with 91, digits only)"><input className="input" value={b.whatsapp} onChange={(e) => set('business', 'whatsapp', e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="Email"><input className="input" value={b.email} onChange={(e) => set('business', 'email', e.target.value)} /></Field>
          <Field label="Working hours"><input className="input" value={b.hours} onChange={(e) => set('business', 'hours', e.target.value)} /></Field>
          <Field label="Logo image URL (optional)" hint="Upload the logo as a product photo first, or paste any image link."><input className="input" value={b.logo_url || ''} onChange={(e) => set('business', 'logo_url', e.target.value)} /></Field>
        </div>
      </div>

      <div className="card card-pad" style={{ marginTop: 20 }}>
        <h3>Shipping by pincode &amp; weight</h3>
        <p className="small muted" style={{ marginTop: 0 }}>
          Each zone matches pincodes by their starting digits (longest match wins). Charge = base rate for the first {s.shipping.zones[0]?.base_weight_g || 500} g, plus the step rate for each extra step. Pincodes that match no zone use the default zone.
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Zone name</th><th>Pincode starts with</th><th>Base weight (g)</th><th>Base rate ₹</th><th>Step (g)</th><th>₹ per step</th><th>Delivery time</th><th></th></tr></thead>
            <tbody>
              {s.shipping.zones.map((z, i) => (
                <tr key={i}>
                  <td><input className="input" value={z.name} onChange={(e) => setZone(i, 'name', e.target.value)} /></td>
                  <td><input className="input" value={Array.isArray(z.prefixes) ? z.prefixes.join(', ') : z.prefixes} onChange={(e) => setZone(i, 'prefixes', e.target.value)} placeholder="e.g. 160, 1406" /></td>
                  <td><input className="input" type="number" value={z.base_weight_g} onChange={(e) => setZone(i, 'base_weight_g', e.target.value)} style={{ width: 90 }} /></td>
                  <td><input className="input" type="number" value={z.base_rate} onChange={(e) => setZone(i, 'base_rate', e.target.value)} style={{ width: 80 }} /></td>
                  <td><input className="input" type="number" value={z.step_g} onChange={(e) => setZone(i, 'step_g', e.target.value)} style={{ width: 80 }} /></td>
                  <td><input className="input" type="number" value={z.step_rate} onChange={(e) => setZone(i, 'step_rate', e.target.value)} style={{ width: 80 }} /></td>
                  <td><input className="input" value={z.days || ''} onChange={(e) => setZone(i, 'days', e.target.value)} style={{ width: 110 }} /></td>
                  <td><button className="btn btn-outline btn-sm" onClick={() => set('shipping', 'zones', s.shipping.zones.filter((_, j) => j !== i))}><Icon name="trash" size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn btn-soft btn-sm" onClick={() => set('shipping', 'zones', [...s.shipping.zones, { id: '', name: 'New zone', prefixes: [], base_weight_g: 500, base_rate: 60, step_g: 500, step_rate: 25, days: '' }])}><Icon name="plus" size={16} /> Add zone</button>
          <Field label={null}>
            <select className="input" value={s.shipping.default_zone} onChange={(e) => set('shipping', 'default_zone', e.target.value)}>
              {s.shipping.zones.map((z) => <option key={z.id || z.name} value={z.id}>Default zone: {z.name}</option>)}
            </select>
          </Field>
          <Field label={null}>
            <input className="input" type="number" style={{ width: 230 }} value={s.shipping.free_above} onChange={(e) => set('shipping', 'free_above', e.target.value)} placeholder="Free shipping above ₹ (0 = off)" title="Free shipping above ₹ (0 = off)" />
          </Field>
          <span className="tiny muted">Free shipping above ₹ (0 = off)</span>
        </div>
        <div className="info-box row" style={{ marginTop: 16 }}>
          <b>Test:</b>
          <input className="input" style={{ width: 120 }} value={test.pincode} onChange={(e) => setTest({ ...test, pincode: e.target.value })} placeholder="Pincode" />
          <input className="input" style={{ width: 90 }} type="number" value={test.kg} onChange={(e) => setTest({ ...test, kg: e.target.value })} /> kg
          <span>→ {testQuote.ok ? <><b>{inr(testQuote.amount)}</b> ({testQuote.zone_name})</> : testQuote.error}</span>
        </div>
      </div>
      <div className="grid g2" style={{ alignItems: 'start', marginTop: 20 }}>
        <BackupCard />
        <AppDownloadCard />
        <AndroidCard />
      </div>
    </>
  );
}

function BackupCard() {
  const { notify } = useStore();
  const [st, setSt] = useState(null);
  const [folder, setFolder] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = () => api('/api/admin/backup').then((x) => { setSt(x); setFolder(x.folder === x.default_folder ? '' : x.folder); });
  useEffect(() => {
    load().catch(() => {});
  }, []);
  if (!st) return <div className="card card-pad"><Spinner /></div>;
  async function act(fn, msg) {
    setBusy(true);
    setError('');
    try {
      setSt(await fn());
      notify(msg);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const last = st.last;
  return (
    <div className="card card-pad stack">
      <h3>Backups</h3>
      <p className="small muted" style={{ margin: 0 }}>
        Every day after 2 AM the store saves a copy of all orders, products, templates and uploaded files. The last 14 days are kept.
        Use a <b>OneDrive</b> folder (C:\Users\…\OneDrive\…) or Google Drive set to <b>“Mirror files”</b> (C:\Users\…\My Drive\…) so a copy is also safe if this PC fails.
        Don't use the G: drive — the background store can't see it.
      </p>
      {last ? (
        <div className={last.ok ? 'ok-box small' : 'error-box'}>
          {last.ok ? <>Last backup: <b>{fmtDate(last.at)}</b> · {fmtSize(last.size)} · {last.files_copied} new file(s)</> : <>Last backup FAILED ({fmtDate(last.at)}): {last.error}</>}
        </div>
      ) : <div className="warn-box small">No backup yet. Click "Back up now" once to check it works.</div>}
      <Field label="Backup folder" hint={`Leave empty to use ${st.default_folder}`}>
        <input className="input" value={folder} placeholder={'e.g. C:\\Users\\YourName\\OneDrive\\YES Print Backups'} onChange={(e) => setFolder(e.target.value)} />
      </Field>
      <ErrorBox error={error} />
      <div className="row">
        <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => act(() => api('/api/admin/backup', { method: 'PUT', body: { folder } }), 'Backup folder saved')}>Save folder</button>
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => api('/api/admin/backup/run', { method: 'POST' }), 'Backup done')}>{busy ? 'Working…' : 'Back up now'}</button>
      </div>
      {st.snapshots.length > 0 && (
        <details className="small">
          <summary style={{ cursor: 'pointer' }}>{st.snapshots.length} saved copies in {st.folder}</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {st.snapshots.map((x) => <li key={x.name}>{x.name} · {fmtSize(x.size)}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

function AndroidCard() {
  const { notify } = useStore();
  const [text, setText] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/admin/android').then((x) => setText(x.assetlinks)).catch(() => setText(''));
  }, []);
  if (text === null) return <div className="card card-pad"><Spinner /></div>;
  async function save() {
    setError('');
    try {
      const r = await api('/api/admin/android', { method: 'PUT', body: { assetlinks: text } });
      setText(r.assetlinks);
      notify('Saved — Android apps verified with this site');
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <div className="card card-pad stack">
      <h3>Android apps (PWABuilder)</h3>
      <p className="small muted" style={{ margin: 0 }}>
        After making the apps on pwabuilder.com, paste the <b>assetlinks.json</b> from the downloaded zip here.
        For two apps (customer + admin), paste both entries inside one list: <code>[ {"{…customer…}"}, {"{…admin…}"} ]</code>.
        This removes the browser address bar from the apps.
      </p>
      <textarea className="input" style={{ minHeight: 160, fontFamily: 'monospace', fontSize: '.8rem' }} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={'[{\n  "relation": ["delegate_permission/common.handle_all_urls"],\n  "target": { "namespace": "android_app", "package_name": "com.yesprintit.app", "sha256_cert_fingerprints": ["AB:CD:…"] }\n}]'} />
      <div className="tiny muted">Served at <a href="/.well-known/assetlinks.json" target="_blank" rel="noreferrer">/.well-known/assetlinks.json</a></div>
      <ErrorBox error={error} />
      <div className="row"><button className="btn btn-primary btn-sm" onClick={save}>Save</button></div>
    </div>
  );
}


const DUE_OPTIONS = Object.entries(DUE_LABEL);

/** Default payment stages for orders above the COD limit (each order can still be changed). */
function StagesEditor({ stages, onChange }) {
  const sum = Math.round(stages.reduce((t, x) => t + (Number(x.percent) || 0), 0) * 100) / 100;
  const upd = (i, k, v) => onChange(stages.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <b className="small">Payment stages for bigger orders</b>
        <div className="tiny muted">How orders above the COD limit are paid. You can still change the stages on any single order.</div>
      </div>
      {stages.map((x, i) => (
        <div key={i} className="pay-edit-row">
          <input className="input" value={x.label} placeholder="e.g. Second payment" onChange={(e) => upd(i, 'label', e.target.value)} />
          <div className="input-suffix"><input className="input" type="number" min="1" max="100" value={x.percent} onChange={(e) => upd(i, 'percent', e.target.value)} /><span>%</span></div>
          <select className="input" value={x.due} onChange={(e) => upd(i, 'due', e.target.value)}>
            {DUE_OPTIONS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="icon-btn-sm danger" disabled={stages.length < 2} onClick={() => onChange(stages.filter((_, j) => j !== i))} title="Remove"><Icon name="trash" size={15} /></button>
        </div>
      ))}
      <div className="row">
        {stages.length < 6 && <button className="btn btn-outline btn-sm" onClick={() => onChange([...stages, { label: stages.length === 1 ? 'Final payment' : 'Second payment', percent: Math.max(0, 100 - sum), due: 'dispatch' }])}>+ Add stage</button>}
        <div className="spacer" />
        <span className={`small ${sum !== 100 ? 'err-text' : ''}`}>Total {sum}% {sum === 100 ? '✓' : '— must be 100%'}</span>
      </div>
    </div>
  );
}

/** Razorpay keys, on/off switch, connection test and webhook details. Saved on its own. */
function OnlinePaymentsCard({ initial }) {
  const { notify, reloadConfig } = useStore();
  const [g, setG] = useState({ enabled: false, razorpay_key_id: '', razorpay_key_secret: '', razorpay_webhook_secret: '', ...initial });
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const st = g.status || {};
  const isLive = g.razorpay_key_id.startsWith('rzp_live_');
  const hook = `${window.location.origin.replace(/^http:\/\/(localhost|127\.)/, 'https://YOUR-DOMAIN')}/api/payments/razorpay/webhook`;

  async function save(extra = {}) {
    setBusy('save');
    setMsg(null);
    try {
      const out = await api('/api/admin/settings', { method: 'PUT', body: { gateway: { ...g, ...extra } } });
      setG({ ...out.gateway });
      reloadConfig?.();
      notify('Online payment settings saved');
      return true;
    } catch (e) {
      setMsg({ bad: true, text: e.message });
      return false;
    } finally {
      setBusy('');
    }
  }
  async function test() {
    setBusy('test');
    setMsg(null);
    try {
      const r = await api('/api/admin/payments/test', { method: 'POST' });
      setMsg({ text: `Connected to Razorpay (${r.mode === 'live' ? 'LIVE — real money' : 'test mode'}).` });
    } catch (e) {
      setMsg({ bad: true, text: e.message });
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="card card-pad stack">
      <div className="row">
        <h3 style={{ margin: 0 }}>Online payments (Razorpay)</h3>
        <div className="spacer" />
        {st.enabled ? <span className={`status ${st.mode === 'live' ? 'p-paid' : 'p-advance_pending'}`}>{st.mode === 'live' ? 'LIVE' : 'Test mode'}</span> : <span className="status s-cancelled">Off</span>}
      </div>
      {st.from_env ? (
        <div className="info-box small">Keys are set on the server (environment variables) and override this screen.</div>
      ) : (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            Razorpay dashboard → <b>Account &amp; Settings → API Keys</b> → Generate key. Start with <b>Test mode</b> keys (rzp_test_…): no real money moves.
            Switch to Live keys after your Razorpay KYC is approved.
          </p>
          <Field label="Key ID"><input className="input" value={g.razorpay_key_id} placeholder="rzp_test_…" onChange={(e) => setG({ ...g, razorpay_key_id: e.target.value.trim() })} /></Field>
          <Field label="Key Secret" hint={g.razorpay_key_secret?.startsWith('••••') ? 'Saved. Type a new one only to replace it.' : 'Shown once by Razorpay when you generate the key.'}>
            <input className="input" type="password" autoComplete="new-password" value={g.razorpay_key_secret} onFocus={(e) => e.target.value.startsWith('••••') && setG({ ...g, razorpay_key_secret: '' })} onChange={(e) => setG({ ...g, razorpay_key_secret: e.target.value })} />
          </Field>
          <label className="switch"><input type="checkbox" checked={!!g.enabled} onChange={(e) => setG({ ...g, enabled: e.target.checked })} /> Accept online payments on the website and apps</label>
          {isLive && g.enabled && <div className="warn-box small"><b>Live keys:</b> customers will pay real money.</div>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => save()}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
            <button className="btn btn-outline btn-sm" disabled={!!busy || !st.mode} onClick={test} title={st.mode ? '' : 'Save the keys first'}>{busy === 'test' ? 'Checking…' : 'Test connection'}</button>
          </div>
          {msg && <div className={msg.bad ? 'error-box small' : 'ok-box small'}>{msg.text}</div>}
          <details className="small">
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Webhook (set up after the store is online)</summary>
            <div className="stack" style={{ marginTop: 8 }}>
              <span className="muted">Makes sure a payment is recorded even if the customer closes the window or loses internet right after paying. Razorpay dashboard → <b>Webhooks → Add new webhook</b>:</span>
              <div>URL: <code className="code-inline">{hook}</code></div>
              <div>Events: <b>payment.captured</b>, <b>payment.authorized</b>, <b>order.paid</b></div>
              <Field label="Webhook secret (the one you type in Razorpay)">
                <input className="input" type="password" autoComplete="new-password" value={g.razorpay_webhook_secret} onFocus={(e) => e.target.value.startsWith('••••') && setG({ ...g, razorpay_webhook_secret: '' })} onChange={(e) => setG({ ...g, razorpay_webhook_secret: e.target.value })} />
              </Field>
              <span className="tiny muted">Without a webhook the store still checks Razorpay whenever the order is opened, so nothing is lost — it just updates a little later.</span>
            </div>
          </details>
        </>
      )}
    </div>
  );
}


/** The Android app customers download from the website's "Get the app" page. */
function AppDownloadCard() {
  const { notify, reloadConfig } = useStore();
  const [m, setM] = useState(null);
  const [pct, setPct] = useState(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    api('/api/admin/app').then(setM).catch(() => setM({}));
  }, []);
  if (!m) return <div className="card card-pad"><Spinner /></div>;

  async function upload(file) {
    setError('');
    if (!file.name.toLowerCase().endsWith('.apk')) return setError('Choose the .apk file — open the PWABuilder zip and pick the file ending in .apk.');
    setPct(0);
    try {
      const out = await uploadTo(`/api/admin/app?version=${encodeURIComponent(m.version || '')}`, file, setPct);
      setM(out);
      reloadConfig?.();
      notify('App uploaded — customers can download it now');
    } catch (e) {
      setError(e.message.includes('413') || /too large/i.test(e.message) ? 'File too large for the server (max 30 MB).' : e.message);
    } finally {
      setPct(null);
    }
  }
  async function save() {
    setError('');
    try {
      setM(await api('/api/admin/app', { method: 'PUT', body: { version: m.version || '', notes: m.notes || '', enabled: !!m.enabled } }));
      setDirty(false);
      reloadConfig?.();
      notify('Saved');
    } catch (e) {
      setError(e.message);
    }
  }
  async function remove() {
    if (!window.confirm('Remove the app from the website? The "Get the app" page will say "coming soon".')) return;
    await api('/api/admin/app', { method: 'DELETE' });
    setM({ enabled: false, downloads: m.downloads });
    reloadConfig?.();
  }
  const set = (k, v) => { setM({ ...m, [k]: v }); setDirty(true); };

  return (
    <div className="card card-pad stack">
      <div className="row">
        <h3 style={{ margin: 0 }}>App download for customers</h3>
        <div className="spacer" />
        {m.file_present && m.enabled ? <span className="status p-paid">On the website</span> : <span className="status s-cancelled">Not available</span>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Upload the <b>customer</b> app here (the .apk from your PWABuilder zip). Customers download it from the <a href="/app" target="_blank" rel="noreferrer">Get the app</a> page.
        Never upload the <b>admin</b> app here.
      </p>
      {m.file_present && (
        <div className="info-box small">
          <b>{m.original_name || 'yesprint.apk'}</b> · {fmtSize(m.size || 0)} · uploaded {fmtDate(m.uploaded_at)} · downloaded <b>{m.downloads || 0}</b> times
        </div>
      )}
      <label className="btn btn-outline btn-sm" style={{ alignSelf: 'flex-start', cursor: 'pointer' }}>
        <Icon name="upload" size={15} /> {pct !== null ? `Uploading… ${pct}%` : m.file_present ? 'Upload a new version' : 'Upload the app (.apk)'}
        <input type="file" hidden accept=".apk,application/vnd.android.package-archive" disabled={pct !== null} onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }} />
      </label>
      <div className="grid g2" style={{ gap: 10 }}>
        <Field label="Version (shown to customers)" hint="e.g. 1.0 or 2026.12">
          <input className="input" value={m.version || ''} maxLength={30} onChange={(e) => set('version', e.target.value)} />
        </Field>
        <Field label="Show on the website">
          <label className="switch" style={{ marginTop: 8 }}><input type="checkbox" checked={!!m.enabled} disabled={!m.file_present} onChange={(e) => set('enabled', e.target.checked)} /> Customers can download it</label>
        </Field>
      </div>
      <Field label="What's new (optional)">
        <textarea className="input" rows={2} maxLength={500} value={m.notes || ''} onChange={(e) => set('notes', e.target.value)} />
      </Field>
      <ErrorBox error={error} />
      <div className="row" style={{ gap: 8 }}>
        <button className="btn btn-primary btn-sm" disabled={!dirty} onClick={save}>Save</button>
        {m.file_present && <button className="btn btn-outline btn-sm" onClick={remove}>Remove app</button>}
      </div>
    </div>
  );
}
