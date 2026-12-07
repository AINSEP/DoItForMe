#!/usr/bin/env bash
# Codex Cloud setup for Do It For Me (Linux container). Runs once with network on.
set -euo pipefail

node -e 'if (Number(process.versions.node.split(".")[0]) < 24) { console.error("Need Node >=24, have "+process.versions.node); process.exit(1) }'

# Headless Electron needs a virtual display plus the usual Chromium libraries.
if command -v apt-get >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"
  $SUDO apt-get update -y
  $SUDO apt-get install -y --no-install-recommends \
    xvfb xauth libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
    libgtk-3-0 libgbm1 libasound2 libxss1 libxshmfence1 libxkbcommon0 \
    libxcomposite1 libxdamage1 libxrandr2 libpango-1.0-0 libcairo2
fi

corepack enable
pnpm install --frozen-lockfile
pnpm run build
echo "DIFM Codex Cloud setup complete."
