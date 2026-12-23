#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
SERVICE_USER="${SUDO_USER:-$USER}"

echo "==> Installing MolLab from $INSTALL_DIR (user: $SERVICE_USER)"

# 1. Python virtual environment + backend dependencies
if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: python3 is required. Run: sudo apt install -y python3 python3-venv python3-pip"
  exit 1
fi

cd "$INSTALL_DIR/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt

# 2. Frontend production build
if ! command -v npm >/dev/null 2>&1; then
  echo "ERROR: npm is required to build the UI. Install Node.js 20+."
  exit 1
fi

cd "$INSTALL_DIR/frontend"
if [ -f "package-lock.json" ]; then
  npm ci
else
  npm install
fi
npm run build

# 3. Git hooks (if present)
if [ -d "$INSTALL_DIR/.githooks" ]; then
  git -C "$INSTALL_DIR" config core.hooksPath .githooks || true
fi

# 4. Install & start systemd service
TMP_UNIT="$(mktemp)"
sed -e "s|__USER__|$SERVICE_USER|g" -e "s|__INSTALL_DIR__|$INSTALL_DIR|g" \
  "$INSTALL_DIR/deploy/mollab.service" > "$TMP_UNIT"
sudo cp "$TMP_UNIT" /etc/systemd/system/mollab.service
rm -f "$TMP_UNIT"

sudo systemctl daemon-reload
sudo systemctl enable mollab.service
sudo systemctl restart mollab.service

HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || echo '<atlas-ip>')"
echo ""
echo "==> MolLab is running!"
echo "    URL:         http://${HOST_IP}:8003"
echo "    Atlas Proxy: http://127.0.0.1:3000/proxy/mollab/v1 (set in MolLab Settings)"
echo ""
echo "Optional firewall rule (adjust subnet):"
echo "    sudo ufw allow from 192.168.1.0/24 to any port 8003 proto tcp"
