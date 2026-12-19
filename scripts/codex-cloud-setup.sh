#!/usr/bin/env bash
# Codex Cloud setup for Do It For Me (Linux container). Runs once with network on.
set -euo pipefail

# Codex Cloud images manage Node with nvm; move to Node 24 (html2canvas-pro engine) when older.
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ] && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  set +u; . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"; nvm install 24 && nvm alias default 24 && nvm use 24; set -u
fi

node -e 'if (Number(process.versions.node.split(".")[0]) < 24) { console.error("Need Node >=24, have "+process.versions.node); process.exit(1) }'

bash "$(dirname "${BASH_SOURCE[0]}")/install-headless-deps.sh" --required

# Managed Node installations can be read-only. Put the pinned pnpm shim on this script's PATH.
shim_dir=$(mktemp -d)
trap 'rm -rf -- "$shim_dir"' EXIT
corepack enable --install-directory "$shim_dir" pnpm
export PATH="$shim_dir:$PATH"
# Corepack uses Node fetch, which needs proxy support enabled on managed Cloud networks.
export NODE_USE_ENV_PROXY="${NODE_USE_ENV_PROXY:-1}"
pnpm --version
pnpm install --frozen-lockfile
pnpm exec playwright-core install chromium
pnpm --filter difm-desktop run build:web
echo "DIFM Codex Cloud setup complete."
