# Hosting the store from your PC (Cloudflare Tunnel) + Android apps with PWABuilder

This guide puts the store online at **https://shop.yesprintit.com**, running on your office PC, and then makes the customer and admin Android apps with **pwabuilder.com** (no Android Studio needed).

---

## Part A — Keep the store running on the PC

### A1. Run the store in the background
Double-click **`install-autostart.bat`** and click **Yes** when Windows asks for permission.

- The store now starts **automatically when Windows starts** (even before anyone logs in).
- It **restarts by itself** within seconds if it ever stops.
- The black window is no longer needed. `start.bat` now only opens the admin portal.
- The log is in `data\server.log`.

| To… | Double-click |
|---|---|
| Restart the store (e.g. after an update) | `restart-store.bat` (update.bat does this for you) |
| Stop auto-start and go back to the black window | `uninstall-autostart.bat` |

### A2. PC settings
- **Settings → System → Power:** Screen can turn off, but set **Sleep = Never** (when plugged in).
- Keep the PC on a **UPS**.
- **Windows Update:** set active hours to your office hours so it restarts at night. The store comes back by itself after a restart.

### A3. Backups (important)
**Admin → Settings → Backups.**
1. Set the backup folder to a cloud-synced folder, for example
   - `C:\Users\YourName\OneDrive\YES Print Backups`, or
   - Google Drive for desktop set to **"Mirror files"**: `C:\Users\YourName\My Drive\YES Print Backups`
   - Don't use the `G:` drive. The background store can't see it.
2. Click **Back up now** once and check that it shows a green "Last backup" line.

The store then backs up by itself every day after 2 AM and keeps the last 14 days.

**To restore after a problem:**
1. Run `uninstall-autostart.bat`.
2. Copy the newest `db\store-….db` from the backup folder to `data\store.db`.
3. Copy `files\uploads` → `data\uploads`, and `files\private` → `data\private`.
4. Run `install-autostart.bat` again.

---

## Part B — Put it online with Cloudflare Tunnel (free)

### B1. Move the domain's DNS to Cloudflare
1. Create a free account at **cloudflare.com** → **Add a domain** → `yesprintit.com` → **Free** plan.
2. Cloudflare copies your current DNS records. **Check the list** before continuing:
   - the **MX** records (email),
   - the records for the current website (`@` and `www`).
3. In **Hostinger → Domains → yesprintit.com → DNS / Nameservers**, change the nameservers to the two Cloudflare shows you.
4. Wait until Cloudflare says the domain is **Active**. This takes from minutes to a few hours. Your current website and email keep working.

### B2. Create the tunnel
1. Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel** → **Cloudflared** → name it `yesprint-pc`.
2. Choose **Windows**. Copy the install command shown. Open **Command Prompt as Administrator** and paste it. The tunnel is now a Windows service that starts with the PC.
3. **Public hostname**:
   - Subdomain `shop` · Domain `yesprintit.com`
   - Service **HTTP** · URL `localhost:8080`
4. Save. Open **https://shop.yesprintit.com**. You should see the store.

Use `shop.` while testing, so the current www.yesprintit.com stays untouched. When you're ready to replace the old site, add another public hostname `www` → `localhost:8080` (and remove the old www DNS record).

### B3. Security checklist
- [ ] Your admin password is strong (`reset-admin.bat` to change it).
- [ ] Each team member has their own login (**Admin → Team**). Switch off logins for people who leave.

---

## Part C — Android apps with PWABuilder

The website is now an installable app (PWA). PWABuilder wraps it into Android apps (Trusted Web Activity, Google's recommended way to publish a website app).

- Updates to the website appear in the apps immediately.
- You only make a new APK if you change the app name, icon or package.

### C1. Customer app
1. Go to **pwabuilder.com** → enter `https://shop.yesprintit.com` → **Start**.
2. **Package for stores → Android → Generate package / Options:**
   - **Package ID:** `com.yesprintit.app`
   - **App name:** `YES Print House` · **Launcher name:** `YES Print`
   - **Start URL:** `/?app=customer`
   - **Signing key:** *Create new*. Fill in your company details and **write down the passwords**.
3. **Download.** You get a zip containing:
   - **`.apk`**: install on phones for testing
   - **`.aab`**: upload to Google Play later
   - **`assetlinks.json`**
   - **`signing.keystore`** + key info. ⚠️ **Back these up safely.** Without them you can never update the app.

### C2. Admin app
Same steps, with these values:
- **Address:** enter `https://shop.yesprintit.com/admin`. PWABuilder then reads the admin app's details.
- **Package ID:** `com.yesprintit.admin`
- **App name:** `YES Print Admin` · **Launcher name:** `YP Admin`
- **Start URL:** `/admin?app=admin`
- **Signing key:** *Create new* (a separate one). Back it up too.

### C3. Verify the apps with your site
This removes the browser address bar at the top of the apps.

1. Open the `assetlinks.json` from **both** zips.
2. Combine them into **one list**:
   ```json
   [
     { …the entry from the customer zip… },
     { …the entry from the admin zip… }
   ]
   ```
3. Go to **Admin → Settings → Android apps (PWABuilder)**, paste the list and **Save**.
4. Check that `https://shop.yesprintit.com/.well-known/assetlinks.json` shows it.

When you publish on Google Play, Play signs the app with **its own key**. Copy the **SHA-256** from *Play Console → your app → Test and release → App integrity → App signing key certificate* and add it to the `sha256_cert_fingerprints` list for that app. Then Save again.

### C4. Install on phones
- Send the `.apk` files on WhatsApp and install them. Allow "Install unknown apps" once.
- If an old Android Studio version of the app is installed, **uninstall it first**. Same package name, different signing key.
- If you still see an address bar at the top, the asset links don't match yet. Check C3, then close and reopen the app.

---

## Part D — After setup, everyday use
| What | How |
|---|---|
| Open the admin portal on the PC | `start.bat`, or http://localhost:8080/admin |
| Open it anywhere | https://shop.yesprintit.com/admin, or the YES Print Admin app |
| Install an update from me | unzip it over the folder → `update.bat` (it restarts the background store) |
| Check backups | Admin → Settings → Backups |
| Server problems | look at `data\server.log`, or run `restart-store.bat` |

**When orders grow:** move to a VPS. Copy the `data` folder to the server, run the store there, and point the Cloudflare tunnel (or DNS) at the new server. The apps keep working because the address stays `shop.yesprintit.com`.
