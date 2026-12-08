#!/usr/bin/env bash
# Shared Chromium and Electron system dependencies for Linux.
set -euo pipefail

apt=()
if command -v apt-get >/dev/null 2>&1; then
  if [ "$(id -u)" -eq 0 ]; then
    apt=(apt-get)
  elif command -v sudo >/dev/null 2>&1 && sudo -n -l apt-get >/dev/null 2>&1; then
    apt=(sudo -n apt-get)
  fi
fi
if [ "${#apt[@]}" -eq 0 ]; then
  if [ "${1:-}" = --required ]; then
    echo 'Privileged apt access is required to install the headless dependencies.' >&2
    exit 1
  fi
  echo 'No privileged apt access; skipping optional headless Electron system packages.' >&2
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
"${apt[@]}" update -y
packages=(xvfb xauth libnss3 libdrm2 libgbm1 libxss1 libxshmfence1 libxkbcommon0
  libxcomposite1 libxdamage1 libxrandr2 libpango-1.0-0 libcairo2)
# Ubuntu 24.04 and newer Debian releases renamed these libraries.
for package in libatk1.0-0 libatk-bridge2.0-0 libcups2 libgtk-3-0 libasound2; do
  if apt-cache show "${package}t64" >/dev/null 2>&1; then
    packages+=("${package}t64")
  else
    packages+=("$package")
  fi
done
"${apt[@]}" install -y --no-install-recommends "${packages[@]}"
