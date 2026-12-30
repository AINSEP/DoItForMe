#!/usr/bin/env bash
# Stdout is the executable path. Source this file to export it in your shell.
difm_install_cloud_chromium() (
  set -u
  cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." || return 1
  cache="${XDG_CACHE_HOME:-$HOME/.cache}/difm/cloud-chromium"

  browser_works() {
    [[ "$1" == /* && -x "$1" ]] && "$1" --version >/dev/null 2>&1
  }

  playwright_path() {
    node --input-type=module -e "import { bundledChromium } from './evals/lib/browser.mjs'; console.log(bundledChromium())" 2>/dev/null
  }

  distro_path() {
    local candidate
    for candidate in chromium chromium-browser; do
      candidate="$(command -v "$candidate")"
      if browser_works "$candidate"; then printf '%s\n' "$candidate"; return; fi
    done
    return 1
  }

  install_distro() {
    command -v apt-get >/dev/null || return 1
    local -a apt
    local package executable
    executable="$(command -v apt-get)"
    for package in chromium chromium-browser; do
      apt=("$executable")
      if [[ "$EUID" != 0 ]]; then
        command -v sudo >/dev/null || return 1
        sudo -n -l "$executable" install -y --no-remove "$package" >/dev/null 2>&1 || continue
        apt=(sudo -n "$executable")
      fi
      "${apt[@]}" install -y --no-remove "$package" >&2 || continue
      distro_path && return
    done
    return 1
  }

  unpack_debian_chromium() (
    # Use the configured Debian repositories when system installation is unavailable.
    [[ -f /etc/debian_version ]] && command -v apt-get >/dev/null && command -v dpkg-deb >/dev/null || return 1
    local staging package
    staging="$(mktemp -d "$cache/debian.XXXXXXXX")" || return 1
    trap 'rm -rf -- "$staging"' EXIT
    cd -- "$staging" || return 1
    apt-get download chromium chromium-common >&2 || return 1
    for package in ./*.deb; do
      dpkg-deb -x "$package" . >&2 || return 1
    done
    browser_works "$staging/usr/lib/chromium/chromium" || return 1
    rm -- ./*.deb || return 1
    trap - EXIT
    printf '%s\n' "$staging/usr/lib/chromium/chromium"
  )

  select_fallback() {
    distro_path || install_distro || unpack_debian_chromium
  }

  cached_fallback() {
    local candidate
    [[ -r "$cache/path" ]] && IFS= read -r candidate < "$cache/path" && browser_works "$candidate" || return 1
    printf '%s\n' "$candidate"
  }

  install_playwright() {
    local candidate
    node node_modules/playwright-core/cli.js install --no-shell chromium >&2 || return 1
    candidate="$(playwright_path)" && browser_works "$candidate" || return 1
    printf '%s\n' "$candidate"
  }

  cache_fallback() {
    local candidate marker
    mkdir -p -- "$cache" || return 1
    candidate="$(select_fallback)" || return 1
    marker="$(mktemp "$cache/path.XXXXXXXX")" || return 1
    printf '%s\n' "$candidate" > "$marker" && mv -f -- "$marker" "$cache/path" || return 1
    printf '%s\n' "$candidate"
  }

  if path="$(playwright_path)" && browser_works "$path"; then
    printf '%s\n' "$path"
  elif ! { cached_fallback || install_playwright || cache_fallback; }; then
    printf '%s\n' 'Could not find or install a usable Chromium executable.' >&2
    return 1
  fi
)

if DIFM_CHROMIUM_PATH="$(difm_install_cloud_chromium)"; then
  export DIFM_CHROMIUM_PATH
  printf '%s\n' "$DIFM_CHROMIUM_PATH"
else
  return 1 2>/dev/null || exit 1
fi
