# YES Print Android apps

> **Easier option:** once the store is online on https://shop.yesprintit.com you can make both apps on **pwabuilder.com** instead, without Android Studio. See **HOSTING.md, Part C**. This guide covers the Android Studio (Capacitor) method.

Two apps are built from the same React code as the website:

| App | Folder | Package name | Who uses it |
|---|---|---|---|
| **YES Print** | `mobile/customer` | `com.yesprintit.app` | Customers: browse, order, upload designs, approve proofs, track orders |
| **YES Print Admin** | `mobile/admin` | `com.yesprintit.admin` | Your team: orders, proofs, payments, products, templates, settings |

Both apps talk to your live store server, so products, prices and orders are always the same as on the website. If you change a price in the admin panel, both apps and the website show it straight away. Only **code/design** changes need a new app build.

> Package names can never be changed after the first upload to Play Store. If you want different ones, change `appId` in `mobile/*/capacitor.config.json` **before** step 3.

---

## Live mode (current setup) — no new APK for code updates

Both apps are in **live mode**: they open your store server's pages directly instead of keeping a copy inside the APK.

- **Code/design updates** (my update zips): run `update.bat` and `start.bat` on the server PC. Phones get the change the next time the app is opened. **No new APK.**
- **Admin panel changes** (products, templates, categories…): instant, as always.
- **Build a new APK only when:** the server address changes, the app icon/name changes, or I say "new APK needed".
- **Server off or phone offline:** the app shows "Can't reach the YES Print server" with a **Try again** button.

**Change the server address** (new Wi-Fi, or moving to the live server): double-click **`app-address.bat`**, type the address, then build both APKs once.
Tip: give the server PC a fixed address in your Wi-Fi router ("DHCP reservation") so it never changes.

**Before the Play Store release:** run `app-address.bat`, enter `https://www.yesprintit.com` and choose **2 = PACKED** for the customer app's final build. Google Play can reject apps that only show a website.

---

## 1. Install once on your computer

1. **Node.js 22 or newer.** You already have this.
2. **Android Studio Otter (2025.2.1) or newer**, from developer.android.com/studio. Install it with the default options. This also installs the Android SDK and Java 21.
3. Open Android Studio once and let it finish downloading its components.

## 2. Set your server address (setup.bat and app-address.bat do this for you)

The apps need to know where your store server is.

Edit these two files in `client/`:

- `client/.env.app` (customer app)
- `client/.env.admin` (admin app)

```
VITE_API_URL=https://www.yesprintit.com
```

Use your real live address, starting with `https://`, without a `/` at the end.

**Testing before the server is live:** run the store on your computer (`npm start`), connect your phone to the same Wi-Fi, and use your computer's IP address instead:

```
VITE_API_URL=http://192.168.1.5:8080
```

On Windows, run `ipconfig` and use the "IPv4 Address" to find your IP. You may need to allow Node.js through the Windows firewall when asked.

## 3. Create the Android projects (once per app)

Open a terminal in the `yesprint-store` folder:

```
cd client
npm install
cd ..

cd mobile/customer
npm install
npm run setup
```

`npm run setup` builds the app, creates the `android` folder and makes the app icons and splash screen from `mobile/customer/assets/`.

Then do the same for the admin app:

```
cd ../admin
npm install
npm run setup
```

## 4. Run the app on your phone

1. On your phone, turn on **Developer options** (Settings → About phone → tap **Build number** 7 times). Then turn on **USB debugging**.
2. Connect the phone to your computer with a USB cable and allow debugging when the phone asks.
3. In `mobile/customer`, run:
   ```
   npm run open
   ```
4. Android Studio opens. Wait for "Gradle sync" to finish (the first time takes several minutes), choose your phone at the top and press the green **Run ▶** button.

You can also use the built-in emulator (Device Manager → create a phone).

## 5. After you change the code or the server address

```
cd mobile/customer      (or mobile/admin)
npm run sync
```

Then press **Run ▶** again in Android Studio.

## 6. Your own logo as the app icon

Replace the PNG files in `mobile/customer/assets/` and `mobile/admin/assets/`, keeping the same names and sizes:

| File | Size | What it is |
|---|---|---|
| `icon-only.png` | 1024×1024 | Full icon |
| `icon-foreground.png` | 1024×1024 | Logo on a transparent background, kept inside the middle 60% |
| `icon-background.png` | 1024×1024 | Background colour |
| `splash.png` / `splash-dark.png` | 2732×2732 | Launch screen (logo in the centre) |

Then run `npm run icons` and `npm run sync`.

## 7. Make the release file for Play Store

1. Open `mobile/customer/android/app/build.gradle`. For every new release, increase `versionCode` (1 → 2 → 3…) and set `versionName` (e.g. "1.0.1").
2. In Android Studio: **Build → Generate Signed App Bundle / APK → Android App Bundle**.
3. Click **Create new…** to make a **keystore**. Choose a strong password.

   ⚠️ **Back up the keystore file and its passwords in a safe place.** If you lose them, you can never update the app on Play Store again (unless you use Play App Signing, which is recommended and is the default for new apps).
4. Choose **release**. The `.aab` file is created in `android/app/release/`.

**Admin app:** you don't have to put it on Play Store publicly. Either:
- choose **APK** in step 2 and send the `.apk` file to your team on WhatsApp (they allow "Install unknown apps" once), or
- upload it to Play Console as **Internal testing**, and only the team email addresses you add can install it.

## 8. Publish on Google Play (customer app)

1. **Create the developer account** at play.google.com/console. There's a one-time USD 25 fee.
   - Register it as an **Organization** in the name of **YCE Industries Pvt. Ltd.** Organization accounts don't have to do the 12-tester / 14-day closed test that new personal accounts must do. An organization account needs a **D-U-N-S number** for the company. It's free to get but can take a few weeks, so apply early.
   - With a personal account, you must first run a closed test with at least 12 testers for 14 days in a row before you can publish.
2. **Create app** → name "YES Print" → App → Free.
3. **Store listing:**
   - short and full description
   - app icon 512×512 (resize `icon-only.png`)
   - feature graphic 1024×500
   - at least 2 phone screenshots
4. **App content:**
   - Privacy policy URL: `https://www.yesprintit.com/policies/privacy`
   - **Data safety:** the app collects name, email, phone number, address and user files (designs). It's used for order processing. It's sent over HTTPS. Users can ask for deletion by email.
   - Ads: No · Content rating questionnaire · Target audience: 18+
5. **Release → Production** (or Closed testing first) → upload the `.aab` → review → **Send for review**. Review usually takes a few days.

## 9. Before going live, check

- [ ] Store server is live on **https://** and `VITE_API_URL` in both `.env` files points to it
- [ ] `npm run sync` was run after changing the address
- [ ] Logged in, placed a test order, uploaded a design, approved a proof, opened an invoice — on a real phone
- [ ] Admin app: proof upload and design download work
- [ ] Privacy policy and terms pages reviewed
- [ ] Keystore backed up

## How it works (for Hitesh / developers)

- Built with **Capacitor 8**. The React build (`client/dist-app` or `client/dist-admin`) is packed inside the APK and calls the API at `VITE_API_URL`.
- `VITE_APP_MODE=admin` makes the app show only the admin panel and login.
- The server allows API calls from the apps' origin (`http://localhost`, set by `androidScheme: "http"`). If you change `androidScheme`, also update `APP_ORIGINS` on the server.
- `cleartext: true` lets you test against `http://` on your Wi-Fi. Once you only use the `https://` server, you can set it to `false`.
- Private files (designs, proofs) open in the phone's browser using a signed link that is valid for 10 minutes (`POST /api/files/:id/link`).
- The Android back button goes back a page inside the app.
