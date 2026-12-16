// Admin → Categories: Product categories and Professions, each with sub-items.
import { useEffect, useState } from 'react';
import { api, assetUrl } from '../lib/api.js';
import { useRouter } from '../lib/router.jsx';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field, Modal } from '../components/ui.jsx';
import { ImagesEditor } from './Catalog.jsx';
import { iconFor } from '../lib/catalog.js';

const LABEL = {
  category: { one: 'category', many: 'Product categories', sub: 'sub-category', example: 'e.g. Calendars' },
  profession: { one: 'profession', many: 'Professions', sub: 'sub-profession', example: 'e.g. Medical' },
};

/** Ordered tree: [{node, children: [...]}] */
export function treeOf(nodes) {
  const tops = nodes.filter((n) => !n.parent_id);
  return tops.map((t) => ({ node: t, children: nodes.filter((n) => n.parent_id === t.id) }));
}

/** <select> of a list with sub-items shown indented. */
export function TreeSelect({ nodes, value, onChange, empty = 'None', disabled }) {
  return (
    <select className="input" value={value || ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} disabled={disabled}>
      <option value="">{empty}</option>
      {treeOf(nodes).map(({ node, children }) => [
        <option key={node.id} value={node.id}>{node.name}{node.active ? '' : ' (hidden)'}</option>,
        ...children.map((c) => <option key={c.id} value={c.id}>{'   — '}{c.name}{c.active ? '' : ' (hidden)'}</option>),
      ])}
    </select>
  );
}

export function CategoriesAdmin() {
  const { query, navigate } = useRouter();
  const { notify } = useStore();
  const kind = query.get('tab') === 'profession' ? 'profession' : 'category';
  const [all, setAll] = useState(null);
  const [edit, setEdit] = useState(null);

  const load = () => api('/api/admin/taxonomy').then(setAll);
  useEffect(() => {
    load();
  }, []);
  if (!all) return <Spinner />;

  const nodes = all.filter((n) => n.kind === kind);
  const tree = treeOf(nodes);
  const L = LABEL[kind];

  async function move(list, i, d) {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const ids = list.map((x) => x.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    // send the whole list of this kind in display order, with the swapped siblings
    const order = [];
    for (const { node, children } of tree) {
      order.push(node.id);
      children.forEach((c) => order.push(c.id));
    }
    const pos = Object.fromEntries(order.map((id, k) => [id, k]));
    const slots = list.map((x) => pos[x.id]).sort((a, b) => a - b);
    ids.forEach((id, k) => (order[slots[k]] = id));
    await api('/api/admin/taxonomy/reorder', { method: 'POST', body: { ids: order } });
    load();
  }
  async function toggle(n) {
    await api(`/api/admin/taxonomy/${n.id}`, { method: 'PUT', body: { ...n, active: !n.active } });
    notify(n.active ? `${n.name} hidden from customers` : `${n.name} is visible`);
    load();
  }
  async function remove(n) {
    const used = n.products + n.templates;
    if (!window.confirm(`Delete "${n.name}"?${used ? `\n\nIt is used by ${n.products} product(s) and ${n.templates} template(s) — they will be left without a ${L.one}.` : ''}`)) return;
    try {
      await api(`/api/admin/taxonomy/${n.id}`, { method: 'DELETE' });
      load();
    } catch (e) {
      notify(e.message);
    }
  }

  const Row = ({ n, list, i, sub }) => (
    <div className={`tax-row ${sub ? 'tax-sub' : ''}`} style={{ opacity: n.active ? 1 : 0.55 }}>
      <span className="tax-img">{n.image ? <img src={assetUrl(n.image)} alt="" /> : <Icon name={iconFor(kind, n.name)} size={22} />}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ color: 'var(--ink)' }}>{n.name}</b>{!n.active && <span className="status s-cancelled" style={{ marginLeft: 6 }}>Hidden</span>}
        <div className="tiny muted">{n.products} product{n.products === 1 ? '' : 's'}{kind === 'profession' ? ` · ${n.templates} template${n.templates === 1 ? '' : 's'}` : ''}</div>
      </div>
      <div className="tax-actions">
        <button className="btn btn-outline btn-sm" onClick={() => move(list, i, -1)} disabled={i === 0} aria-label="Up"><Icon name="up" size={14} /></button>
        <button className="btn btn-outline btn-sm" onClick={() => move(list, i, 1)} disabled={i === list.length - 1} aria-label="Down"><Icon name="down" size={14} /></button>
        {!sub && <button className="btn btn-soft btn-sm" onClick={() => setEdit({ kind, parent_id: n.id, name: '', image: '', active: true })}><Icon name="plus" size={14} /> Sub</button>}
        <button className="btn btn-soft btn-sm" onClick={() => setEdit({ ...n })}>Edit</button>
        <button className="btn btn-outline btn-sm" onClick={() => toggle(n)}>{n.active ? 'Hide' : 'Show'}</button>
        <button className="btn btn-outline btn-sm" onClick={() => remove(n)} aria-label="Delete"><Icon name="trash" size={14} /></button>
      </div>
    </div>
  );

  return (
    <>
      <div className="row">
        <h1 style={{ margin: 0 }}>Categories</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => setEdit({ kind, parent_id: null, name: '', image: '', active: true })}>
          <Icon name="plus" size={18} /> Add {L.one}
        </button>
      </div>
      <div className="tabs" style={{ maxWidth: 420, marginTop: 14 }}>
        <button className={kind === 'category' ? 'active' : ''} onClick={() => navigate('/admin/categories', { replace: true })}>Product categories</button>
        <button className={kind === 'profession' ? 'active' : ''} onClick={() => navigate('/admin/categories?tab=profession', { replace: true })}>Professions</button>
      </div>
      <p className="small muted">
        Customers see these on the first screen as <b>{kind === 'category' ? 'Shop by Product Category' : 'Shop by Profession'}</b>, in this order.
        Add a photo to each for nicer tiles. Items with no products {kind === 'profession' ? 'or templates ' : ''}are hidden from customers automatically.
        Then set each product's {kind === 'category' ? 'category' : 'professions'} in <b>Products</b>{kind === 'profession' ? ', and each template\'s profession in Templates' : ''}.
      </p>

      <div className="card">
        {tree.map(({ node, children }, i) => (
          <div key={node.id} className="tax-group">
            <Row n={node} list={tree.map((t) => t.node)} i={i} />
            {children.map((c, k) => <Row key={c.id} n={c} list={children} i={k} sub />)}
          </div>
        ))}
        {!tree.length && <div className="empty">No {L.many.toLowerCase()} yet.</div>}
      </div>

      {edit && <NodeForm value={edit} nodes={nodes} label={L} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}

function NodeForm({ value, nodes, label, onClose, onSaved }) {
  const { notify } = useStore();
  const [n, setN] = useState(value);
  const [error, setError] = useState('');
  const hasKids = n.id && nodes.some((x) => x.parent_id === n.id);
  const parents = nodes.filter((x) => !x.parent_id && x.id !== n.id);
  const parentName = nodes.find((x) => x.id === n.parent_id)?.name;

  async function save() {
    setError('');
    try {
      await api(n.id ? `/api/admin/taxonomy/${n.id}` : '/api/admin/taxonomy', { method: n.id ? 'PUT' : 'POST', body: n });
      notify('Saved');
      onSaved();
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal onClose={onClose}>
      <div className="card-pad stack">
        <h3>{n.id ? `Edit ${n.name}` : n.parent_id ? `New ${label.sub} in ${parentName}` : `New ${label.one}`}</h3>
        <Field label="Name"><input className="input" autoFocus value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} placeholder={label.example} /></Field>
        <Field label="Place it under" hint={hasKids ? 'It has sub-items, so it stays at the top level.' : null}>
          <select className="input" value={n.parent_id || ''} disabled={hasKids} onChange={(e) => setN({ ...n, parent_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Top level (main {label.one})</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Tile photo (optional)">
          <ImagesEditor images={n.image ? [n.image] : []} onChange={(v) => setN({ ...n, image: v[v.length - 1] || '' })} max={1} />
        </Field>
        <label className="switch"><input type="checkbox" checked={n.active} onChange={(e) => setN({ ...n, active: e.target.checked })} /> Visible to customers</label>
        <ErrorBox error={error} />
        <div className="row"><button className="btn btn-primary" onClick={save}>Save</button><button className="btn btn-outline" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}
