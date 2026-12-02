#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "============================================"
echo "  veridoc-rag — One-Click Start"
echo "============================================"
echo ""

# 1. Ensure .env exists
if [ ! -f .env ]; then
  echo "[INFO] No .env found. Copying from .env.example ..."
  cp .env.example .env
  echo "[INFO] .env created with default values."
else
  echo "[INFO] .env already exists."
fi
echo ""

# 2. Build and start all containers
echo "[INFO] Running: docker compose up -d --build"
echo ""
docker compose up -d --build
echo ""

# 3. Print access URL
source .env 2>/dev/null || true
FRONTEND_PORT="${FRONTEND_PORT:-4200}"
BACKEND_PORT="${BACKEND_PORT:-8080}"

# Best-effort LAN IP discovery, so other devices on the same network can open
# the workspace. Prefer the address macOS/Linux uses for outbound traffic.
LAN_IP=""
if command -v ipconfig >/dev/null 2>&1; then
  LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
fi
if [ -z "${LAN_IP}" ] && command -v hostname >/dev/null 2>&1; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
fi
if [ -z "${LAN_IP}" ] && command -v ip >/dev/null 2>&1; then
  LAN_IP="$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1); exit}')"
fi

echo "============================================"
echo "  Startup complete!"
echo "  Frontend:  http://localhost:${FRONTEND_PORT}"
echo "  Backend:   http://localhost:${BACKEND_PORT}/api/health"
if [ -n "${LAN_IP}" ]; then
  echo "  LAN:       http://${LAN_IP}:${FRONTEND_PORT}  (same Wi-Fi / network)"
  echo "             Tip: install it as a desktop app from Chrome/Edge"
  echo "             (the install prompt appears on localhost; over a LAN IP"
  echo "             you need HTTPS for PWA installation to be offered)."
fi
echo "============================================"
echo "  Tip: open http://localhost:${FRONTEND_PORT} in Chrome or Edge and"
echo "  click the install icon in the address bar to run VeriDoc as a"
echo "  standalone desktop window."
echo "============================================"
