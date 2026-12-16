import { useStore } from '../lib/store.jsx';
import { PageHero } from '../components/Layout.jsx';
import { Icon } from '../components/ui.jsx';
import { Link } from '../lib/router.jsx';
import { inr, waLink } from '../lib/format.js';

export function About() {
  const { config } = useStore();
  const b = config?.business || {};
  return (
    <>
      <PageHero crumbs="About & Contact" title="About YES Print House" text="India's largest file cover manufacturer — a venture of YCE Industries Pvt. Ltd. Printing, packaging and branding for businesses across India." />
      <section className="section">
        <div className="container grid g2" style={{ alignItems: 'start' }}>
          <div>
            <div className="eyebrow">Who we are</div>
            <h2>Always Yes to quality printing</h2>
            <p>YES Print House prints file covers, stationery and marketing material for doctors, hospitals, CAs, advocates, schools and businesses. Every order is designed in-house, proofed with you, printed on offset and digital presses and delivered PAN India.</p>
            <p>Choose from ready templates or upload your own design, pick your options, see the price instantly, and track your order from proof to delivery in your account.</p>
          </div>
          <div className="card card-pad stack">
            <h3>Contact us</h3>
            {(b.phones || []).map((p) => <a key={p} href={`tel:${p.replace(/\s/g, '')}`} className="contact-line"><Icon name="phone" size={18} /> {p}</a>)}
            <a href={waLink(b.whatsapp)} target="_blank" rel="noreferrer" className="contact-line"><Icon name="chat" size={18} style={{ color: 'var(--green)' }} /> Chat on WhatsApp</a>
            {b.email && <a href={`mailto:${b.email}`} className="contact-line"><Icon name="mail" size={18} /> {b.email}</a>}
            <div className="contact-line"><Icon name="pin" size={18} /> {b.address}</div>
            <div className="contact-line"><Icon name="clock" size={18} /> {b.hours}</div>
            <a className="btn btn-wa" href={waLink(b.whatsapp)} target="_blank" rel="noreferrer"><Icon name="chat" size={18} /> Get a free quote</a>
          </div>
        </div>
      </section>
    </>
  );
}

export function Policy({ kind }) {
  const { config } = useStore();
  const b = config?.business || {};
  const p = config?.payment || {};
  const pages = {
    shipping: ['Shipping Policy', [
      'We deliver PAN India through trusted courier partners.',
      'Shipping charges are calculated at checkout from your delivery pincode and the total weight of your order.',
      'Delivery time starts after you approve the proof (and, for larger orders, after the advance is received). Typical transit times are shown at checkout for your zone.',
      'You will see the courier and tracking details in your account once your order is dispatched.',
    ]],
    refund: ['Refund & Reprint Policy', [
      'Because every order is custom printed, we send a digital proof before printing. Please check spellings, phone numbers and details carefully before you approve.',
      'If the printed product does not match the approved proof, or arrives damaged, tell us within 48 hours of delivery with photos and we will reprint at no cost.',
      'We cannot refund or reprint for errors that were present in an approved proof or in a customer-supplied design file.',
      'Orders can be cancelled from your account free of charge until printing starts, as long as no payment has been made. After that, please call us.',
    ]],
    privacy: ['Privacy Policy', [
      `${b.name || 'YES Print House'} collects your name, contact details, delivery address and the design files you upload only to process and deliver your orders.`,
      'Your design files and proofs are private: only you and our team can open them.',
      'We do not sell your personal data. We may contact you on phone, email or WhatsApp about your orders and offers; you can opt out any time.',
      `For any privacy request write to ${b.email || 'us'}.`,
    ]],
    terms: ['Terms & Conditions', [
      'Prices shown are per piece for the selected quantity slab and options. GST and shipping are added at checkout.',
      `Orders up to ${inr(p.cod_limit)} can be paid Cash on Delivery. Larger orders require a ${p.advance_percent}% advance before printing and the balance before dispatch.`,
      'Colours may vary slightly between screen and print. Minor variations in cutting and colour are normal in commercial printing.',
      'You confirm that you have the right to print any logo, name or artwork you upload.',
    ]],
  };
  const [title, paras] = pages[kind] || pages.terms;
  return (
    <>
      <PageHero crumbs={title} title={title} />
      <div className="container" style={{ maxWidth: 820, padding: '40px 24px 80px' }}>
        {paras.map((t) => <p key={t}>{t}</p>)}
        <p className="small muted">Questions? <Link to="/about">Contact us</Link>.</p>
      </div>
    </>
  );
}
