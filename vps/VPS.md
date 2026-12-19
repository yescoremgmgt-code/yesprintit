# Moving the YES Print store from the PC to the VPS

Everything the store knows (orders, customers, products, designs, uploaded photos, logins,
settings, banners, reviews) is in the **`data`** folder. Moving the store = copying the
project folder **with** `data` to the VPS and starting it there. The web address stays
`https://shop.yescore.dpdns.org`, so both Android apps keep working with no new APK.

---

## Step 1: On the PC, stop the store and pack it

1. Admin → Settings → Backup → **Run backup now** (a safety copy).
2. Stop the store on the PC so no new order lands in the old copy:
   - run **`uninstall-autostart.bat`** (stops the background store), and
   - close any `start.bat` window.
3. Open **PowerShell** and pack the folder (skips the heavy folders that the VPS rebuilds):

   ```powershell
   cd D:\yes
   tar -czf yesprint-store.tgz --exclude=node_modules --exclude=android --exclude=backups yesprint-store
   ```

4. Copy it to the VPS. Use the same user and IP you use for CoreTeam
   (Hostinger: hPanel → VPS → Overview shows the IP; the user is usually `root`):

   ```powershell
   scp D:\yes\yesprint-store.tgz root@YOUR_VPS_IP:/opt/
   ```

## Step 2: On the VPS, unpack and start

```bash
cd /opt
tar -xzf yesprint-store.tgz
cd yesprint-store
sudo bash vps/setup.sh
```

The script installs Node.js 22 if it's missing, builds the website and runs the store as a
service called `yesprint`. It starts on boot and restarts itself if it ever stops. When it
finishes it says **"Store is running … on port 8080"**.

If it says port 8080 is already used, run `sudo PORT=8090 bash vps/setup.sh` and use 8090 below.

## Step 3: Connect shop.yescore.dpdns.org (one command)

```bash
sudo bash vps/connect-domain.sh
```

It finds out how yescore.dpdns.org reaches the VPS (Cloudflare Tunnel, nginx or Caddy) and
adds the shop the same way, without touching yescore. It backs up any file it edits. Follow
what it prints at the end. If it says *"I could not find…"*, send Claude everything it printed.

The manual steps below (3–4B) are only needed if you want to do it by hand.

## Manual: find out how yescore.dpdns.org reaches the VPS

```bash
systemctl is-active cloudflared; ls /etc/cloudflared ~/.cloudflared 2>/dev/null
```

- Shows **active** and/or a `config.yml` → you use a **Cloudflare Tunnel**. Do **4A**.
- Otherwise (nginx, with the domain pointing at the VPS IP) → do **4B**.

## Step 4A: Cloudflare Tunnel

1. Open the tunnel's config file (`/etc/cloudflared/config.yml`, or `~/.cloudflared/config.yml`):

   ```bash
   sudo nano /etc/cloudflared/config.yml
   ```

2. Under `ingress:`, add the shop line **above** the last `- service: http_status:404` line:

   ```yaml
   ingress:
     - hostname: yescore.dpdns.org
       service: http://localhost:3000
     - hostname: shop.yescore.dpdns.org      # add
       service: http://localhost:8080        # add
     - service: http_status:404
   ```

3. Point the name at this tunnel and restart it (use the tunnel name or ID from the config file):

   ```bash
   cloudflared tunnel route dns --overwrite-dns <TUNNEL-NAME-OR-ID> shop.yescore.dpdns.org
   sudo systemctl restart cloudflared
   ```

## Step 4B: nginx

1. In Cloudflare → DNS for yescore.dpdns.org, add a record **A · `shop` · your VPS IP**,
   orange cloud ON (if `shop` already exists as a CNAME to the tunnel, edit/replace it).
2. On the VPS:

   ```bash
   sudo cp vps/nginx-shop.conf /etc/nginx/sites-available/shop
   sudo ln -s /etc/nginx/sites-available/shop /etc/nginx/sites-enabled/shop
   sudo nginx -t && sudo systemctl reload nginx
   ```

   For HTTPS, use the same method you used for yescore (Cloudflare "Flexible/Full", or
   `sudo certbot --nginx -d shop.yescore.dpdns.org`).

## Step 5: Check, then switch off the PC tunnel

1. Open https://shop.yescore.dpdns.org in **Incognito**, log in to Admin and check the
   orders and designs are there. Open both apps.
2. **Important:** if the PC is still running the old tunnel, stop it now (`taskkill /IM cloudflared.exe /F`
   and remove it from start-up). If the same tunnel runs on both the PC and the VPS,
   Cloudflare sends some visitors to the PC and some to the VPS.
3. Admin → Settings → Backup: the backups now go to `/opt/yesprint-store/backups`.
   To keep a copy off the VPS, download one from there now and then.

---

## Updating the website later (one click from the PC)

1. Make your changes on the PC, or unzip an update from Claude over `D:\yes\yesprint-store`.
   You can check them locally first with `start.bat` → http://localhost:8080.
2. Double-click **`deploy-vps.bat`**.
   - The first time, it asks for your VPS login (e.g. `root@123.45.67.89`) and remembers it.
   - It sends only the code. Orders, customers, designs, photos and keys stay on the VPS untouched.
   - It rebuilds and restarts the store, which takes about a minute. The website and both apps
     show the change straight away, with no new APK.

To skip typing the VPS password every time, run this once in PowerShell on the PC:

```powershell
ssh-keygen -t ed25519            # press Enter for every question
type $env:USERPROFILE\.ssh\id_ed25519.pub | ssh root@YOUR_VPS_IP "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys"
```

Important: once the store runs on the VPS, the PC copy is only for editing code. Its
orders and customers are an old copy, so don't take orders on the PC.

## Useful commands

| What | Command |
|---|---|
| Is it running? | `sudo systemctl status yesprint` |
| Live log | `sudo journalctl -u yesprint -f` |
| Restart | `sudo systemctl restart yesprint` |
| Reset admin password | `cd /opt/yesprint-store && sudo -u $(stat -c %U server/index.js) node server/reset-admin.js admin@yesprintit.com NewPassword123` |
