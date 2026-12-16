// Team: admins (full access) and designers (templates only).
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { Icon, Spinner, ErrorBox, Field } from '../components/ui.jsx';
import { fmtDate } from '../lib/format.js';

const EMPTY = { name: '', email: '', phone: '', password: '', role: 'designer' };

export function TeamAdmin() {
  const { user, notify } = useStore();
  const [team, setTeam] = useState(null);
  const [form, setForm] = useState(null);
  const [pw, setPw] = useState({}); // id -> new password being typed
  const [error, setError] = useState('');

  const load = () => api('/api/admin/team').then(setTeam);
  useEffect(() => {
    load();
  }, []);
  if (!team) return <Spinner />;

  async function add(e) {
    e.preventDefault();
    setError('');
    try {
      const r = await api('/api/admin/team', { method: 'POST', body: form });
      notify(r.note || `${r.name} added as ${r.role}`);
      setForm(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }
  async function update(u, body, msg) {
    try {
      await api(`/api/admin/team/${u.id}`, { method: 'PUT', body });
      notify(msg);
      load();
    } catch (err) {
      notify(err.message);
    }
  }

  return (
    <>
      <div className="row">
        <h1 style={{ margin: 0 }}>Team</h1>
        <div className="spacer" />
        <button className="btn btn-primary" onClick={() => setForm(EMPTY)}><Icon name="plus" size={18} /> Add member</button>
      </div>
      <div className="info-box small" style={{ margin: '12px 0 18px' }}>
        <b>Admin</b> — full access: orders, payments, products, templates (approve), settings, team.<br />
        <b>Designer</b> — can only upload and edit their own templates. Their uploads wait for an admin's approval.
        Everyone logs in on the website (<b>/admin</b>) or in the <b>YES Print Admin</b> app.
      </div>

      {form && (
        <form className="card card-pad stack" style={{ marginBottom: 18 }} onSubmit={add}>
          <h3>Add team member</h3>
          <div className="grid g2" style={{ gap: 12 }}>
            <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
            <Field label="Role">
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="designer">Designer</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Field label="Email (login)"><input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
            <Field label="Mobile"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Password" hint="At least 8 characters — share it with them privately"><input className="input" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          </div>
          <ErrorBox error={error} />
          <div className="row"><button className="btn btn-primary">Add</button><button type="button" className="btn btn-outline" onClick={() => setForm(null)}>Cancel</button></div>
        </form>
      )}

      <div className="grid team-grid">
        {team.map((u) => (
          <div key={u.id} className="card card-pad" style={{ opacity: u.active ? 1 : 0.6 }}>
            <div className="row" style={{ gap: 8 }}>
              <b style={{ color: 'var(--ink)' }}>{u.name}</b>
              <span className={`status ${u.role === 'admin' ? 's-printing' : 's-approved'}`}>{u.role === 'admin' ? 'Admin' : 'Designer'}</span>
              {!u.active && <span className="status s-cancelled">Switched off</span>}
              {u.id === user.id && <span className="tiny muted">(you)</span>}
            </div>
            <div className="small muted">{u.email}{u.phone ? ` · ${u.phone}` : ''}</div>
            <div className="tiny muted">Templates uploaded: {u.templates} · added {fmtDate(u.created_at).split(',').slice(0, 2).join(',')}</div>
            {u.id !== user.id && (
              <div className="stack" style={{ marginTop: 12 }}>
                <div className="row" style={{ gap: 6 }}>
                  <select className="input" style={{ width: 'auto', flex: 1 }} value={u.role} onChange={(e) => update(u, { role: e.target.value }, e.target.value === 'customer' ? `${u.name} removed from team` : 'Role updated')}>
                    <option value="designer">Designer</option>
                    <option value="admin">Admin</option>
                    <option value="customer">Remove from team</option>
                  </select>
                  <button className="btn btn-outline btn-sm" onClick={() => update(u, { active: !u.active }, u.active ? `${u.name} switched off` : `${u.name} switched on`)}>
                    {u.active ? 'Switch off' : 'Switch on'}
                  </button>
                </div>
                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <input className="input" placeholder="New password" value={pw[u.id] || ''} onChange={(e) => setPw({ ...pw, [u.id]: e.target.value })} />
                  <button className="btn btn-soft btn-sm" disabled={!pw[u.id]} onClick={() => { update(u, { new_password: pw[u.id] }, 'Password changed'); setPw({ ...pw, [u.id]: '' }); }}>Set</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
