#!/usr/bin/env bash
# YES Print store - apply an update on the VPS.
# 1. Copy the update zip to the VPS and unzip it over this folder (replace files)
# 2. Run:  sudo bash vps/update.sh
# Your data (orders, designs, uploads, logins) in data/ is not touched.
set -e
cd "$(dirname "$0")/.."
# the user the store runs as (from the service), so the data folder keeps the right owner
RUN_USER="$(systemctl show yesprint -p User --value 2>/dev/null)"
[ -n "$RUN_USER" ] || RUN_USER="$(stat -c %U data 2>/dev/null || echo root)"
chown -R "$RUN_USER":"$RUN_USER" .
echo "Building the website..."
sudo -u "$RUN_USER" npm --prefix client install --no-audit --no-fund
sudo -u "$RUN_USER" npm --prefix client run build
echo "Restarting the store..."
systemctl restart yesprint
sleep 2
systemctl is-active --quiet yesprint && echo "Update done - the store is running. Apps update themselves when reopened." || { journalctl -u yesprint -n 40 --no-pager; exit 1; }
