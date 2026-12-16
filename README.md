# YES Print House — E-commerce Store

React storefront + Node.js API for **yesprintit.com**, rebuilt from the Hostinger AI site with the same purple YES Print theme.

## What's included

**Storefront (React)**
- Home page (hero, categories, best-sellers, Template Studio, industries, process, FAQ, WhatsApp CTA)
- Product catalogue with search and category filters (16 products from the current site)
- Product configurator:
  - **Choose a template** (with "details to print" + optional logo) **or upload your own design** (PDF, CDR, AI, PSD, JPG, PNG… up to 25 MB)
  - Options with per-piece add-on prices — pocket, spine, clip, lamination, corners for file covers
  - Quantity slabs (rate card) with live price, "buy more, save more" table, any quantity
- Template Studio page filtered by industry (Dental, Orthopaedic, CA, Advocate…)
- Cart → checkout with pincode-based shipping, GST and automatic payment rule
- Customer accounts: register/login, order history, **proof approval / request changes**, cancel before printing, printable GST invoice (CGST+SGST inside Punjab, IGST outside)

**Admin panel** (`/admin`)
- Dashboard: orders today, waiting for proof, changes requested, advance pending, revenue/collected
- Orders: filter, search, download customer designs/logos, **upload proof** → customer approves, update status/payment/tracking, history log
- Products: photos upload, rate-card slabs, options & choices, weight, featured/visible, templates on/off
- Templates: add/edit with photos per industry
- Customers list
- **Categories:** product categories and professions (each with sub-categories, tile photos, order, show/hide). Customers start from "Shop by Product Category" or "Shop by Profession" and can go either way
- **Team:** add admins and designers. Designers only see the template portal; their uploads wait for admin approval
- **Template portal:** bulk upload up to 50 at once, camera/gallery upload on phones, front/back/inside photo labels, industry list, search, reorder, Popular/New tags, approve/reject with a note, automatic photo shrinking
- Settings: COD limit, advance %, GST, own-design charge, shipping zones by pincode + weight (with a test calculator), business details

**Payments**
- Orders up to the COD limit (default ₹5,000) → Cash on Delivery
- Bigger orders → advance % (default 50%) before printing, balance before dispatch
- Today: admin marks advances as received. Online gateway (Razorpay) is built in and switches on when keys are added (see below).

## Home page, search and reviews

- **Home page** looks like Amazon / Flipkart: search bar, category icons, banner slider, then rows of products
  — first "Designs for you" (all uploaded designs in random order, with profession filters), then Best Sellers, Shop by Profession, Recently Viewed, one row per category, New Designs.
- **Admin → Homepage**: upload banners (computer 1600×500 px, phone 1080×600 px), choose where each opens,
  reorder or hide rows, pick Best Sellers, and switch the old "Shop by Category / Profession" buttons back on.
  The four starter banners are in `client/public/banners/` — replace them from Admin → Homepage.
- **Reviews**: customers rate products after their order is marked *Delivered* (My Orders → order).
  Stars show only when real reviews exist. Hide or delete reviews in **Admin → Reviews**.

## Android apps

A customer app and a separate admin app are in `mobile/`. Setup, testing and Play Store steps are in **ANDROID.md**.

## Requirements

- **Node.js 22.13 or newer** (uses Node's built-in SQLite — the server needs **no npm packages**)
- npm only for building the React site

## Quick start on Windows

1. Install **Node.js 22+** and **Android Studio**.
2. Double-click **setup.bat** (once). It asks for the store address for the apps, builds the website and creates both Android projects.
3. Double-click **start.bat** to run the store. The web portal opens at http://localhost:8080/admin.
4. **reset-admin.bat** sets your admin password. **update.bat** applies future updates. **app-address.bat** changes the server address the Android apps use.

**Going online from your PC + Android apps with PWABuilder:** see **HOSTING.md** (Cloudflare Tunnel, auto-start, backups, PWABuilder).

The Android Studio apps run in **live mode**: they load their screens from the store server, so code updates reach phones without a new APK (see ANDROID.md).

## Run it

```bash
# 1. Build the website (one time, and after any change in client/)
cd client && npm install && npm run build && cd ..

# 2. Start the store
ADMIN_EMAIL=you@yesprintit.com ADMIN_PASSWORD='choose-a-strong-password' npm start
```

Open http://localhost:8080. Log in with the admin email/password, then go to `/admin`.
On first start the admin account is created; if you don't set `ADMIN_PASSWORD`, a random one is printed in the console once.

A ready-built `client/dist` is included so step 1 can be skipped for a first look.

**Development (hot reload):** `npm run dev:server` in one terminal and `npm run dev:client` in another → http://localhost:5173

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | 8080 | Web server port |
| `DATA_DIR` | `./data` | Database, uploads, secret key — **back this folder up** |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | — | First admin account |
| `APP_SECRET` | auto-generated in `data/.secret` | Signs login tokens |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | — | Turns on online payment |
| `APP_ORIGINS` | `http://localhost,https://localhost,capacitor://localhost` | Addresses allowed to call the API (the Android apps) |

## Deploying (any VPS / cloud server)

**Moving from the PC to a VPS:** follow `vps/VPS.md` (setup script, Cloudflare Tunnel or nginx).


1. Install Node.js 22.13+ on the server, copy this folder, build the client.
2. Run with a process manager, e.g. `npm i -g pm2 && pm2 start "npm start" --name yesprint && pm2 save`.
3. Put Nginx (or Caddy) in front for HTTPS and point the domain to it. With Nginx, set `client_max_body_size 30m;` so 25 MB design uploads work.
4. Back up the `data/` folder daily (it holds `store.db` and all uploaded files).

## Online payments (Razorpay) and payment stages

See **PAYMENTS.md**: test keys, testing on your PC, payment stages, webhook, going live.

## Turning on online payments later (older notes)

1. Create a Razorpay account and get the Key ID and Secret (test mode first).
2. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` and restart.
3. Customers then see "Pay online" for the advance/balance on their order page; payments are verified on the server.

The Razorpay adapter (`server/lib/payments.js`) has not been tested against a live account — test it in Razorpay test mode before going live. Other gateways (Cashfree, PhonePe, PayU) can be added there with the same three methods.

## Things to fill in

- **Rate cards:** quantity slabs and option prices are sample values (file covers end at ₹12.50 for 2,000 pcs, matching the website offer). Edit each product in Admin → Products.
- **Photos:** upload product and template photos in Admin; until then branded placeholders are shown.
- **Logo:** Admin → Settings → Logo image URL.
- **GSTIN:** Admin → Settings (invoices switch to "Tax Invoice" once added).
- **Policies:** shipping/refund/privacy/terms text in `client/src/pages/Info.jsx` is a starting draft — have it reviewed.
- **Testimonial & client names** on the home page were copied from the current site; replace them with real ones if those were placeholders.

## Project structure

```
server/            Node API (no dependencies)
  index.js         web server, static files, admin bootstrap
  routes.js        all API endpoints
  lib/             db (SQLite), auth, http helpers, payments
  seed-data.js     starting products, templates, settings
shared/pricing.js  price / shipping / GST / payment-plan logic (used by server and website)
client/            React website (Vite) — also builds the Android apps
mobile/customer    Android customer app (Capacitor)
mobile/admin       Android admin app (Capacitor)
  src/pages/       storefront pages
  src/admin/       admin panel
```
