#!/usr/bin/env bash
# =====================================================================
#  YES Print store - connect shop.yescore.dpdns.org to the store on this VPS
#  Run AFTER vps/setup.sh, from the project folder:
#      sudo bash vps/connect-domain.sh
#  It finds out how yescore.dpdns.org reaches this VPS (Cloudflare Tunnel,
#  nginx or Caddy) and adds the shop the same way. Nothing of yescore is
#  changed; every file it edits is backed up first (*.bak-yesprint).
# =====================================================================
set -e
cd "$(dirname "$0")/.."
DOMAIN="${DOMAIN:-shop.yescore.dpdns.org}"
if [ -z "$PORT" ]; then
  PORT="$(systemctl show yesprint -p Environment 2>/dev/null | grep -o 'PORT=[0-9]*' | cut -d= -f2)"
fi
PORT="${PORT:-8080}"
STAMP="$(date +%Y%m%d-%H%M)"

[ "$(id -u)" = "0" ] || { echo "Please run with sudo:  sudo bash vps/connect-domain.sh"; exit 1; }
curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null || {
  echo "The store is not answering on port $PORT. Run  sudo bash vps/setup.sh  first."; exit 1; }
echo "Store found on port $PORT. Connecting $DOMAIN ..."
echo

line() { echo " --------------------------------------------------------------"; }

# ---------------------------------------------------------------- 1. Cloudflare Tunnel
CF_UNIT="$(systemctl list-unit-files 2>/dev/null | awk '/^cloudflared/ {print $1; exit}')"
CF_CFG=""
for f in /etc/cloudflared/config.yml /etc/cloudflared/config.yaml /root/.cloudflared/config.yml /home/*/.cloudflared/config.yml; do
  [ -f "$f" ] && { CF_CFG="$f"; break; }
done
CF_TOKEN=0
if [ -n "$CF_UNIT" ] && systemctl cat "$CF_UNIT" 2>/dev/null | grep -q -- '--token'; then CF_TOKEN=1; fi
# A config file can be left over from an old setup: use the tunnel route only if cloudflared is running
# and no web server (Caddy / nginx) is serving this VPS.
WEB_ACTIVE=0
{ systemctl is-active --quiet caddy 2>/dev/null || systemctl is-active --quiet nginx 2>/dev/null; } && WEB_ACTIVE=1
if [ "$WEB_ACTIVE" = 1 ] || ! pgrep -x cloudflared >/dev/null; then
  [ -n "$CF_CFG" ] && echo "(Ignoring $CF_CFG - cloudflared is not what serves this VPS.)"
  CF_CFG=""; CF_TOKEN=0
fi

if [ "$CF_TOKEN" = 1 ] && [ -z "$CF_CFG" ]; then
  line
  echo "  yescore uses a Cloudflare Tunnel that is managed from the Cloudflare website."
  echo "  Add the shop there (2 minutes):"
  echo "   1. dash.cloudflare.com -> Zero Trust -> Networks -> Tunnels"
  echo "   2. Click your tunnel -> Configure -> Public Hostname -> Add a public hostname"
  echo "   3. Subdomain: shop   Domain: yescore.dpdns.org   Path: (empty)"
  echo "      Service type: HTTP   URL: localhost:$PORT"
  echo "   4. Save. If it says a DNS record already exists, delete the old 'shop'"
  echo "      record in DNS first (it pointed to the tunnel on the PC), then save again."
  line
  exit 0
fi

if [ -n "$CF_CFG" ]; then
  echo "Found a Cloudflare Tunnel config: $CF_CFG"
  if grep -q "$DOMAIN" "$CF_CFG"; then
    echo "  $DOMAIN is already in it - not changing it. Check it says  service: http://localhost:$PORT"
  else
    cp "$CF_CFG" "$CF_CFG.bak-yesprint-$STAMP"
    python3 - "$CF_CFG" "$DOMAIN" "$PORT" <<'PY'
import re, sys
path, domain, port = sys.argv[1], sys.argv[2], sys.argv[3]
lines = open(path).read().split('\n')
for i, l in enumerate(lines):
    m = re.match(r'^(\s*)-\s*service:\s*http_status:\d+', l)
    if m:
        ind = m.group(1)
        lines[i:i] = [f'{ind}- hostname: {domain}', f'{ind}  service: http://localhost:{port}']
        break
else:
    sys.exit('No catch-all "- service: http_status:404" line found in the ingress list; add the shop lines by hand (see vps/VPS.md).')
open(path, 'w').write('\n'.join(lines))
PY
    echo "  Added $DOMAIN -> http://localhost:$PORT (backup: $CF_CFG.bak-yesprint-$STAMP)"
  fi
  TUNNEL="$(awk -F': *' '/^tunnel:/ {print $2; exit}' "$CF_CFG" | tr -d '"'"'"' ')"
  CF_HOME="$(dirname "$CF_CFG")"
  CERT=""
  for c in "$CF_HOME/cert.pem" /root/.cloudflared/cert.pem /home/*/.cloudflared/cert.pem /etc/cloudflared/cert.pem; do [ -f "$c" ] && { CERT="$c"; break; }; done
  if command -v cloudflared >/dev/null && [ -n "$TUNNEL" ]; then
    if [ -n "$CERT" ] && cloudflared --origincert "$CERT" tunnel route dns --overwrite-dns "$TUNNEL" "$DOMAIN"; then
      echo "  DNS for $DOMAIN now points to this tunnel."
    else
      line
      echo "  Could not update DNS automatically. In Cloudflare -> DNS for yescore.dpdns.org,"
      echo "  edit (or add) the record:  CNAME   shop   ->   $TUNNEL.cfargotunnel.com   (orange cloud ON)"
      line
    fi
  fi
  if [ -n "$CF_UNIT" ]; then
    systemctl restart "$CF_UNIT" && echo "  Tunnel restarted."
  else
    echo "  Restart cloudflared the same way you started it for yescore, so it reads the new config."
  fi
  echo
  echo "Done. Open https://$DOMAIN in a private/incognito window in about a minute."
  echo "Then STOP the tunnel on the office PC (taskkill /IM cloudflared.exe /F) if it still runs."
  exit 0
fi

# ---------------------------------------------------------------- 2. Caddy
if systemctl is-active --quiet caddy 2>/dev/null && [ -f /etc/caddy/Caddyfile ]; then
  echo "Found Caddy (/etc/caddy/Caddyfile)."
  if grep -q "$DOMAIN" /etc/caddy/Caddyfile; then
    echo "  $DOMAIN is already in the Caddyfile - not changing it."
  else
    cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.bak-yesprint-$STAMP"
    printf '\n%s {\n\trequest_body {\n\t\tmax_size 30MB\n\t}\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$PORT" >> /etc/caddy/Caddyfile
    if caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
      systemctl reload caddy && echo "  Added $DOMAIN to Caddy and reloaded it (Caddy gets the HTTPS certificate by itself)."
    else
      cp "/etc/caddy/Caddyfile.bak-yesprint-$STAMP" /etc/caddy/Caddyfile
      echo "  Caddy did not accept the change - put the old Caddyfile back. Send this to Claude:"
      caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile 2>&1 | tail -5
      exit 1
    fi
  fi
  NGINX_OR_CADDY=1
fi

# ---------------------------------------------------------------- 3. nginx
if [ -z "$NGINX_OR_CADDY" ] && command -v nginx >/dev/null && systemctl is-active --quiet nginx; then
  echo "Found nginx."
  CONF=/etc/nginx/sites-available/yesprint-shop
  if grep -rqs "server_name[^;]*$DOMAIN" /etc/nginx/sites-enabled /etc/nginx/conf.d; then
    echo "  nginx already has $DOMAIN - not changing it."
  else
    sed "s#127.0.0.1:8080#127.0.0.1:$PORT#" vps/nginx-shop.conf > "$CONF"
    if [ -d /etc/nginx/sites-enabled ]; then ln -sf "$CONF" /etc/nginx/sites-enabled/yesprint-shop
    else cp "$CONF" /etc/nginx/conf.d/yesprint-shop.conf; fi
    nginx -t && systemctl reload nginx && echo "  Added $DOMAIN to nginx."
  fi
  NGINX_OR_CADDY=1
  USES_SSL=0
  grep -rqs "listen[^;]*443" /etc/nginx/sites-enabled /etc/nginx/conf.d && USES_SSL=1
fi

if [ -n "$NGINX_OR_CADDY" ]; then
  IP="$(curl -s4 --max-time 5 https://api.ipify.org || hostname -I | awk '{print $1}')"
  line
  echo "  Now in Cloudflare -> DNS for yescore.dpdns.org:"
  echo "    - delete the old 'shop' record (a CNAME to ...cfargotunnel.com = the tunnel on the PC)"
  echo "    - add:   Type A    Name shop    IPv4 $IP"
  echo "      Proxy (orange/grey cloud): exactly the same as your 'yescore.dpdns.org' record"
  echo "  The shop works about a minute after the DNS change."
  line
  if [ "${USES_SSL:-0}" = 1 ] && command -v certbot >/dev/null; then
    read -r -p "  yescore uses an HTTPS certificate here. Add the DNS record, wait 1 minute, then press Enter to get one for the shop... " _
    certbot --nginx -d "$DOMAIN" --non-interactive --redirect || echo "  certbot failed - send me the message above."
  fi
  echo
  echo "Done. Open https://$DOMAIN in a private/incognito window."
  echo "Then STOP the tunnel on the office PC (taskkill /IM cloudflared.exe /F) if it still runs."
  exit 0
fi

# ---------------------------------------------------------------- 4. not recognised
line
echo "  I could not find a Cloudflare Tunnel, nginx or Caddy on this VPS."
echo "  Please copy everything below and send it to Claude:"
line
echo "== port 80/443 =="; ss -ltnp '( sport = :80 or sport = :443 )' 2>/dev/null || true
echo "== docker =="; (command -v docker >/dev/null && docker ps --format '{{.Names}}  {{.Image}}  {{.Ports}}') || echo "no docker"
echo "== services =="; systemctl list-units --type=service --state=running --no-pager 2>/dev/null | grep -Ei 'nginx|caddy|apache|httpd|traefik|cloudflared|pm2|node|docker' || true
exit 1
