#!/usr/bin/env bash
# =====================================================================
#  YES Print store - one-time setup on a Linux VPS (Ubuntu / Debian)
#  Run from the project folder:   sudo bash vps/setup.sh
#  Other port:                    sudo PORT=8090 bash vps/setup.sh
#  It installs Node.js 22 if needed, builds the website, and runs the
#  store as a background service ("yesprint") that starts on boot and
#  restarts by itself if it ever stops.
# =====================================================================
set -e
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"
PORT="${PORT:-8080}"
RUN_USER="${SUDO_USER:-root}"

[ "$(id -u)" = "0" ] || { echo "Please run with sudo:  sudo bash vps/setup.sh"; exit 1; }
[ -f server/index.js ] || { echo "Run this from inside the yesprint-store folder."; exit 1; }

echo "[1/5] Node.js..."
need_node=1
if command -v node >/dev/null 2>&1; then
  v="$(node -p 'process.versions.node')"
  node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)" && need_node=0
  [ $need_node = 1 ] && echo "      Node $v is too old (need 22.13 or newer) - upgrading..."
fi
if [ $need_node = 1 ]; then
  apt-get update -y && apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "      using Node $(node -p 'process.versions.node')"

echo "[2/5] Checking port $PORT..."
if ss -ltn "( sport = :$PORT )" | grep -q LISTEN && ! systemctl is-active --quiet yesprint; then
  echo "      Port $PORT is already used by another program on this VPS:"
  ss -ltnp "( sport = :$PORT )" || true
  echo "      Run again with a free port, e.g.:  sudo PORT=8090 bash vps/setup.sh"
  exit 1
fi

echo "[3/5] Building the website (takes a minute)..."
chown -R "$RUN_USER":"$RUN_USER" "$APP_DIR"
sudo -u "$RUN_USER" npm --prefix client install --no-audit --no-fund
sudo -u "$RUN_USER" npm --prefix client run build

echo "[4/5] Creating the background service..."
cat > /etc/systemd/system/yesprint.service <<UNIT
[Unit]
Description=YES Print store
After=network.target

[Service]
User=$RUN_USER
WorkingDirectory=$APP_DIR
Environment=PORT=$PORT
Environment=BACKUP_DIR=$APP_DIR/backups
ExecStart=$(command -v node) --no-warnings server/index.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable yesprint >/dev/null
systemctl restart yesprint

echo "[5/5] Testing..."
for i in $(seq 1 15); do
  curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null && break
  sleep 1
done
if curl -fs "http://127.0.0.1:$PORT/api/health" >/dev/null; then
  echo
  echo " =============================================================="
  echo "  Store is running on this VPS at  http://127.0.0.1:$PORT"
  echo "  Next: point shop.yescore.dpdns.org to it (see vps/VPS.md, step 4)"
  echo
  echo "  Useful commands:"
  echo "    sudo systemctl status yesprint      is it running?"
  echo "    sudo journalctl -u yesprint -f      live log (Ctrl+C to exit)"
  echo "    sudo systemctl restart yesprint     restart"
  echo "    sudo bash vps/update.sh             after copying an update"
  echo " =============================================================="
else
  echo "The store did not start. Last lines of the log:"
  journalctl -u yesprint -n 40 --no-pager
  exit 1
fi
