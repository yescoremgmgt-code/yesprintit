// Starting catalogue, taken from yesprintit.com's product list and "starting from" prices.
// Quantity slabs, option add-on prices and weights are SAMPLE values — edit them in Admin → Products.

const slabs = (start, steps) => steps.map(([min_qty, factor]) => ({ min_qty, price: Math.round(start * factor * 100) / 100 }));

// File-cover slabs end at ₹12.50 for 2,000 pcs, matching the site's ₹25,000 = 2,000 covers offer.
const FILE_COVER_SLABS = [
  { min_qty: 100, price: 18 },
  { min_qty: 250, price: 16 },
  { min_qty: 500, price: 14.5 },
  { min_qty: 1000, price: 13 },
  { min_qty: 2000, price: 12.5 },
];

const FILE_COVER_OPTIONS = [
  {
    key: 'pocket',
    label: 'Pocket',
    choices: [
      { label: 'No pocket', price: 0 },
      { label: 'Single pocket', price: 1.5 },
      { label: 'Double pocket', price: 2.5 },
    ],
  },
  {
    key: 'spine',
    label: 'Spine',
    choices: [
      { label: 'Without spine', price: 0 },
      { label: 'With spine', price: 2 },
    ],
  },
  {
    key: 'clip',
    label: 'Clip',
    choices: [
      { label: 'No clip', price: 0 },
      { label: 'Plastic clip', price: 1.5 },
      { label: 'Metal clip', price: 3 },
    ],
  },
  {
    key: 'lamination',
    label: 'Lamination',
    choices: [
      { label: 'Gloss lamination', price: 0 },
      { label: 'Matt lamination', price: 0.5 },
      { label: 'Velvet lamination', price: 2 },
    ],
  },
  {
    key: 'corners',
    label: 'Corners',
    choices: [
      { label: 'Square corners', price: 0 },
      { label: 'Rounded corners', price: 0.3 },
    ],
  },
];

const paperOptions = (choices) => [{ key: 'paper', label: 'Paper', choices }];
const sidesOption = { key: 'sides', label: 'Printing', choices: [{ label: 'Single side', price: 0 }, { label: 'Both sides', price: 0.5 }] };
const SMALL = [[100, 1.6], [250, 1.35], [500, 1.15], [1000, 1]];
const BULK = [[500, 1.6], [1000, 1.3], [2500, 1.1], [5000, 1]];

export const PRODUCTS = [
  {
    slug: 'doctor-file-covers', name: 'Doctor File Covers', category: 'File Covers', featured: 1, uses_templates: 1, weight_g: 45,
    short: 'Professional file covers for doctors, clinics, hospitals and diagnostic centres.',
    description: 'Maintain a professional and organised presentation for patient documents with Doctor File Cover Printing from YES Print. Suitable for doctors, clinics, hospitals and diagnostic centres. Choose a ready template, add your clinic details, pick pocket, spine and clip options — we print and deliver across India.',
    slabs: FILE_COVER_SLABS, options: FILE_COVER_OPTIONS, hsn: '4820',
  },
  {
    slug: 'ca-file-covers', name: 'CA File Covers', category: 'File Covers', featured: 1, uses_templates: 1, weight_g: 45,
    short: 'Keep client documents organised and professionally presented.',
    description: 'Keep financial documents organised and professionally presented with CA File Cover Printing by YES Print. Ideal for chartered accountant firms, tax consultants and audit offices.',
    slabs: FILE_COVER_SLABS, options: FILE_COVER_OPTIONS, hsn: '4820',
  },
  {
    slug: 'advocate-file-covers', name: 'Advocate File Covers', category: 'File Covers', featured: 0, uses_templates: 1, weight_g: 45,
    short: 'Case file covers for advocates and law firms.',
    description: 'Durable, professionally printed case file covers for advocates, law chambers and legal firms, with space for case details.',
    slabs: FILE_COVER_SLABS, options: FILE_COVER_OPTIONS, hsn: '4820',
  },
  {
    slug: 'school-file-covers', name: 'School File Covers', category: 'File Covers', featured: 0, uses_templates: 1, weight_g: 45,
    short: 'File covers for schools, colleges and coaching institutes.',
    description: 'Branded file covers for schools, colleges and coaching institutes — admissions, student records and certificates.',
    slabs: FILE_COVER_SLABS, options: FILE_COVER_OPTIONS, hsn: '4820',
  },
  {
    slug: 'office-file-covers', name: 'Office File Covers', category: 'File Covers', featured: 0, uses_templates: 1, weight_g: 40,
    short: 'Office file covers for corporates, banks and offices.',
    description: 'Professional office file covers for corporates, law firms, CA offices, banks and institutions.',
    slabs: slabs(7, SMALL), options: FILE_COVER_OPTIONS, hsn: '4820',
  },
  {
    slug: 'pamphlets', name: 'Pamphlets', category: 'Marketing', featured: 1, uses_templates: 0, weight_g: 6,
    short: 'Share your business, services or announcements.',
    description: 'Share your business, services or important information through professionally printed pamphlets from YES Print.',
    slabs: slabs(1.5, BULK), options: [...paperOptions([{ label: '90 GSM art paper', price: 0 }, { label: '130 GSM art paper', price: 0.6 }, { label: '170 GSM art paper', price: 1.1 }]), sidesOption], hsn: '4911',
  },
  {
    slug: 'brochures', name: 'Brochures', category: 'Marketing', featured: 0, uses_templates: 0, weight_g: 15,
    short: 'Bi-fold and tri-fold brochures for your brand.',
    description: 'Folded brochures that present your services clearly — bi-fold and tri-fold, printed on premium art paper.',
    slabs: slabs(12, SMALL), options: [{ key: 'fold', label: 'Fold', choices: [{ label: 'Bi-fold', price: 0 }, { label: 'Tri-fold', price: 1 }] }, ...paperOptions([{ label: '130 GSM art paper', price: 0 }, { label: '170 GSM art paper', price: 1.5 }])], hsn: '4911',
  },
  {
    slug: 'catalogues', name: 'Catalogues', category: 'Marketing', featured: 0, uses_templates: 0, weight_g: 120,
    short: 'Present your products in an organised format.',
    description: 'Present your products and information in an organised and professional format with catalogue printing.',
    slabs: slabs(30, SMALL), options: [{ key: 'pages', label: 'Pages', choices: [{ label: '8 pages', price: 0 }, { label: '12 pages', price: 10 }, { label: '16 pages', price: 20 }] }], hsn: '4911',
  },
  {
    slug: 'letterheads', name: 'Letterheads', category: 'Stationery', featured: 0, uses_templates: 0, weight_g: 5,
    short: 'Consistent, professional official communication.',
    description: 'Give your official communication a consistent and professional appearance with letterhead printing on bond paper.',
    slabs: slabs(3, BULK), options: paperOptions([{ label: '80 GSM bond', price: 0 }, { label: '100 GSM bond', price: 0.5 }]), hsn: '4911',
  },
  {
    slug: 'envelopes', name: 'Envelopes', category: 'Stationery', featured: 0, uses_templates: 0, weight_g: 12,
    short: 'Branded envelopes for official correspondence.',
    description: 'Make your official correspondence look more organised with professionally printed envelopes.',
    slabs: slabs(8, SMALL), options: [{ key: 'size', label: 'Size', choices: [{ label: 'DL (9" x 4")', price: 0 }, { label: 'A4 (12" x 10")', price: 4 }] }], hsn: '4817',
  },
  {
    slug: 'business-cards', name: 'Business Cards', category: 'Stationery', featured: 0, uses_templates: 0, weight_g: 3,
    short: 'Visiting cards that make a strong first impression.',
    description: 'Professional business card printing for businesses, doctors and professionals across India.',
    slabs: slabs(1, BULK), options: [{ key: 'finish', label: 'Finish', choices: [{ label: 'Matt', price: 0 }, { label: 'Gloss', price: 0 }, { label: 'Velvet touch', price: 1.5 }] }], hsn: '4911',
  },
  {
    slug: 'prescription-pads', name: 'Prescription Pads', category: 'Stationery', featured: 0, uses_templates: 0, weight_g: 300,
    short: 'Clear, professional prescription pads.',
    description: 'Make everyday prescriptions clear and professional with prescription pad printing (price per pad).',
    slabs: slabs(6, SMALL), options: [{ key: 'leaves', label: 'Leaves per pad', choices: [{ label: '50 leaves', price: 0 }, { label: '100 leaves', price: 5 }] }], hsn: '4820',
  },
  {
    slug: 'certificates', name: 'Certificates', category: 'Stationery', featured: 0, uses_templates: 0, weight_g: 10,
    short: 'Presentable certificates to recognise achievement.',
    description: 'Create a professional and presentable way to recognise achievements with certificate printing.',
    slabs: slabs(8, SMALL), options: paperOptions([{ label: '250 GSM card', price: 0 }, { label: '300 GSM textured', price: 3 }]), hsn: '4911',
  },
  {
    slug: 'stickers-labels', name: 'Stickers & Labels', category: 'Packaging', featured: 0, uses_templates: 0, weight_g: 2,
    short: 'Clean, professional labels for products and packaging.',
    description: 'Give your products and business materials a clean and professional look with sticker and label printing.',
    slabs: slabs(2, BULK), options: [{ key: 'cut', label: 'Cutting', choices: [{ label: 'Square cut', price: 0 }, { label: 'Die cut', price: 0.8 }] }], hsn: '4821',
  },
  {
    slug: 'notebooks-diaries', name: 'Notebooks & Diaries', category: 'Stationery', featured: 0, uses_templates: 0, weight_g: 350,
    short: 'Branded diaries for offices and promotions.',
    description: 'Professionally printed diaries for businesses, institutions and offices — for regular and promotional use.',
    slabs: slabs(80, SMALL), options: [], hsn: '4820',
  },
  {
    slug: 'paper-bags', name: 'Carry / Paper Bags', category: 'Packaging', featured: 0, uses_templates: 0, weight_g: 60,
    short: 'Practical branded bags for your customers.',
    description: 'Give your customers a practical and professional way to carry their purchases with printed paper bags.',
    slabs: slabs(11, SMALL), options: [], hsn: '4819',
  },
];

// Template catalogue (industries from the site's Template Studio). Photos are added in Admin → Templates.
export const TEMPLATES = [
  ['doctor-file-covers', 'Dental File Cover – Gold Smile', 'Dental'],
  ['doctor-file-covers', 'Dental File Cover – Teal Care', 'Dental'],
  ['doctor-file-covers', 'Orthopaedic File Cover – Spine & Joint', 'Orthopaedic'],
  ['doctor-file-covers', 'Skin & Dermatology File Cover', 'Skin / Dermatology'],
  ['doctor-file-covers', 'Diagnostic Centre File Cover', 'Diagnostic Centre'],
  ['doctor-file-covers', 'Hospital File Cover – Multispeciality', 'Hospitals'],
  ['doctor-file-covers', 'Gynecologist File Cover', 'Gynecologist'],
  ['doctor-file-covers', 'Maternity Hospital File Cover', 'Maternity Hospital'],
  ['doctor-file-covers', 'Physiotherapy File Cover', 'Physiotherapy'],
  ['doctor-file-covers', 'Ayurvedic Clinic File Cover', 'Ayurvedic'],
  ['ca-file-covers', 'CA File Cover – Navy & Gold', 'CA'],
  ['ca-file-covers', 'CA File Cover – Classic Blue', 'CA'],
  ['advocate-file-covers', 'Advocate File Cover – Scales of Justice', 'Advocate'],
  ['school-file-covers', 'School File Cover – Bright Future', 'School'],
  ['office-file-covers', 'Corporate File Cover – Minimal', 'Corporate'],
];

export const DEFAULT_SETTINGS = {
  // Home page (Admin → Homepage): banners, product rows and their order
  homepage: {
    show_choice_buttons: false, // the older "Shop by Category / Shop by Profession" buttons
    banners: [
      { image: '/banners/doctor-file-covers.svg', mobile_image: '/banners/doctor-file-covers-m.svg', title: 'Doctor File Covers', link: '/products/doctor-file-covers', active: true },
      { image: '/banners/calendars.svg', mobile_image: '/banners/calendars-m.svg', title: 'Calendars 2027', link: '/products/calendars', active: true },
      { image: '/banners/own-design.svg', mobile_image: '/banners/own-design-m.svg', title: 'Print your own design', link: '/products', active: true },
      { image: '/banners/professions.svg', mobile_image: '/banners/professions-m.svg', title: 'Designs for every profession', link: '/shop?first=profession', active: true },
    ],
    rows: [
      { key: 'design_feed', title: 'Designs for you', active: true },
      { key: 'bestsellers', title: 'Best Sellers', active: true },
      { key: 'professions', title: 'Shop by Profession', active: true },
      { key: 'recent', title: 'Recently Viewed', active: true },
      { key: 'categories', title: 'One row for each product category', active: true },
      { key: 'new_designs', title: 'New Designs', active: true },
    ],
    bestseller_ids: [], // empty = products ticked "Featured"
    hidden_categories: [],
  },
  // Industry list for templates (Admin → Templates → Industries). Controls the filter buttons in the store.
  industries: [
    'Dental', 'Orthopaedic', 'Skin / Dermatology', 'Gynecologist', 'Maternity Hospital', 'Hospitals',
    'Diagnostic Centre', 'Physiotherapy', 'Ayurvedic', 'Pediatric', 'ENT', 'Eye Care', 'General Physician',
    'CA', 'Advocate', 'School', 'Corporate',
  ],
  business: {
    name: 'YES Print House',
    legal_name: 'YCE Industries Pvt. Ltd.',
    tagline: 'Always Yes',
    phones: ['+91 884 703 7612', '+91 884 703 4984'],
    whatsapp: '918847037612',
    email: 'info@yesprintit.com',
    address: 'SCO 12 & 13, Sai Market, Dhakoli, Zirakpur, Punjab',
    hours: 'Mon–Sat, 10am–7pm',
    gstin: '',
    instagram: '',
    facebook: '',
  },
  payment: {
    cod_limit: 5000, // orders up to this total (₹) can be Cash on Delivery
    advance_percent: 50, // (older setting, used only if "stages" is empty)
    // Payment stages for orders above the COD limit. due: order | approval | dispatch | delivery | manual
    stages: [
      { label: 'First payment (advance)', percent: 50, due: 'order' },
      { label: 'Final payment', percent: 50, due: 'dispatch' },
    ],
  },
  // Online payments (Admin → Settings → Online payments). Secrets are never sent to the browser.
  gateway: { enabled: false, razorpay_key_id: '', razorpay_key_secret: '', razorpay_webhook_secret: '' },
  tax: { gst_percent: 18, prices_include_gst: false, apply_on_shipping: true },
  design: { upload_charge: 150 }, // per item when the customer uploads their own design
  shipping: {
    free_above: 0, // 0 = no free shipping
    default_zone: 'national',
    zones: [
      { id: 'tricity', name: 'Tricity (Chandigarh, Mohali, Panchkula, Zirakpur)', prefixes: ['160', '1401', '1403', '1406', '1341'], base_weight_g: 500, base_rate: 40, step_g: 500, step_rate: 15, days: '1–2 days' },
      { id: 'north', name: 'Punjab, Haryana, Himachal, Delhi', prefixes: ['11', '12', '13', '14', '15', '17'], base_weight_g: 500, base_rate: 60, step_g: 500, step_rate: 25, days: '2–4 days' },
      { id: 'national', name: 'Rest of India', prefixes: [], base_weight_g: 500, base_rate: 80, step_g: 500, step_rate: 35, days: '4–7 days' },
      { id: 'special', name: 'North-East, J&K, Andaman', prefixes: ['18', '19', '78', '79', '744'], base_weight_g: 500, base_rate: 120, step_g: 500, step_rate: 50, days: '6–10 days' },
    ],
  },
};
