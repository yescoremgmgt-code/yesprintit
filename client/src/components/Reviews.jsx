// Ratings & reviews: product page section, and the "Rate your products" card on a delivered order.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { Stars } from './StoreRows.jsx';
import { Icon, Thumb } from './ui.jsx';
import { fmtDate } from '../lib/format.js';

export function ProductReviews({ slug }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    api(`/api/products/${slug}/reviews`).then(setData).catch(() => setData({ rating: { count: 0 }, stars: [], reviews: [] }));
  }, [slug]);
  if (!data) return null;
  const { rating, stars, reviews } = data;
  return (
    <section className="reviews-sec" id="reviews">
      <h2>Ratings &amp; Reviews</h2>
      {!rating.count ? (
        <p className="muted">No reviews yet. Customers can rate this product after their order is delivered.</p>
      ) : (
        <div className="reviews-grid">
          <div className="rv-summary card card-pad">
            <div className="rv-big">{rating.avg.toFixed(1)}<span>/5</span></div>
            <Stars rating={rating} size="lg" showCount={false} />
            <div className="small muted">{rating.count} rating{rating.count === 1 ? '' : 's'} from verified buyers</div>
            <div className="rv-bars">
              {stars.map((s) => (
                <div key={s.stars} className="rv-bar">
                  <span>{s.stars}★</span>
                  <div><i style={{ width: `${rating.count ? (s.count / rating.count) * 100 : 0}%` }} /></div>
                  <span>{s.count}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="rv-list">
            {reviews.map((r, i) => (
              <div key={i} className="rv-item">
                <div className="row" style={{ gap: 10 }}>
                  <span className={`rv-pill r${r.rating}`}>{r.rating} ★</span>
                  <b>{r.name}</b>
                  <span className="rv-verified"><Icon name="check" size={13} stroke={3} /> Verified buyer</span>
                </div>
                {r.comment && <p>{r.comment}</p>}
                <div className="tiny muted">{fmtDate(r.created_at)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const labels = ['', 'Poor', 'Below average', 'Good', 'Very good', 'Excellent'];
  return (
    <div className="star-pick" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={(hover || value) >= n ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`}>★</button>
      ))}
      <span className="small muted">{labels[hover || value]}</span>
    </div>
  );
}

/** Shown on an order once it is delivered. */
export function RateOrder({ order }) {
  const [mine, setMine] = useState(null);
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState('');
  const items = [];
  for (const l of order.items) if (!items.some((x) => x.product_id === l.product_id)) items.push(l);

  useEffect(() => {
    api(`/api/orders/${order.order_no}/reviews`).then((list) => {
      setMine(list);
      setDraft(Object.fromEntries(list.map((r) => [r.product_id, { rating: r.rating, comment: r.comment }])));
    }).catch(() => setMine([]));
  }, [order.order_no]);
  if (order.status !== 'delivered' || !mine) return null;

  const save = async (pid) => {
    const d = draft[pid] || {};
    if (!d.rating) return setMsg('Please choose the stars first.');
    setBusy(pid);
    setMsg('');
    try {
      const list = await api(`/api/orders/${order.order_no}/reviews`, { method: 'POST', body: { product_id: pid, rating: d.rating, comment: d.comment || '' } });
      setMine(list);
      setMsg('Thank you! Your review is saved.');
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(null);
    }
  };
  const set = (pid, k, v) => setDraft((x) => ({ ...x, [pid]: { ...x[pid], [k]: v } }));

  return (
    <div className="card card-pad rate-card">
      <h3><Icon name="star" size={18} /> Rate your products</h3>
      <p className="small muted" style={{ marginTop: 0 }}>Your rating helps other customers choose. It shows on the product page with your first name.</p>
      {items.map((l) => {
        const saved = mine.find((r) => r.product_id === l.product_id);
        const d = draft[l.product_id] || {};
        const changed = !saved || saved.rating !== d.rating || (saved.comment || '') !== (d.comment || '');
        return (
          <div key={l.product_id} className="rate-line">
            <div className="row" style={{ gap: 12 }}>
              <Thumb src={l.design?.template_image || l.image} name={l.product_name} />
              <b>{l.product_name}</b>
            </div>
            <StarPicker value={d.rating || 0} onChange={(v) => set(l.product_id, 'rating', v)} />
            <textarea className="input" rows={2} maxLength={1000} placeholder="What did you like? (optional)" value={d.comment || ''} onChange={(e) => set(l.product_id, 'comment', e.target.value)} />
            <div className="row">
              {saved && !changed && <span className="small" style={{ color: 'var(--green-600)', fontWeight: 600 }}><Icon name="check" size={14} stroke={3} /> Saved</span>}
              <div className="spacer" />
              {changed && <button className="btn btn-primary btn-sm" disabled={busy === l.product_id} onClick={() => save(l.product_id)}>{saved ? 'Update review' : 'Submit review'}</button>}
            </div>
          </div>
        );
      })}
      {msg && <div className="small" style={{ marginTop: 8, fontWeight: 600 }}>{msg}</div>}
    </div>
  );
}
