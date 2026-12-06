// Launches Playwright's bundled Chromium (never Google Chrome.app, never channel: 'chrome').
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

function cacheDir() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (process.platform === 'win32') return path.join(os.homedir(), 'AppData/Local/ms-playwright');
  return path.join(os.homedir(), '.cache/ms-playwright');
}

const CANDIDATES = [
  'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  'chrome-linux64/chrome',
  'chrome-linux/chrome',
  'chrome-win64/chrome.exe',
];

/** The Chromium this playwright-core expects, or else the newest bundled Chromium in the Playwright cache. */
export function bundledChromium() {
  const expected = chromium.executablePath();
  if (expected && existsSync(expected)) return expected;
  const root = cacheDir();
  const dirs = existsSync(root) ? readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  for (const d of dirs) for (const c of CANDIDATES) {
    const p = path.join(root, d, c);
    if (existsSync(p)) return p;
  }
  throw new Error('No Playwright bundled Chromium found. Run `npx playwright-core install chromium` once.');
}

export function isolatedChromium() {
  const executable = realpathSync(bundledChromium());
  if (!/(?:\/chromium-\d+\/|\/Google Chrome for Testing\.app\/|\/Chromium\.app\/)/u.test(executable) ||
      /\/Google Chrome\.app\//u.test(executable)) {
    throw new Error('AINSEP requires Playwright’s bundled Chrome for Testing or Chromium.');
  }
  return executable;
}

export async function launchBrowser({ headless = true, log = () => {}, isolatedHome }) {
  const executablePath = isolatedHome ? isolatedChromium() : bundledChromium();
  if (/Google Chrome\.app/.test(executablePath)) throw new Error('Refusing to drive Google Chrome.app.');
  const server = await chromium.launchServer({ executablePath, headless,
    ...(isolatedHome && { env: { PATH: '/usr/bin:/bin', HOME: isolatedHome, XDG_CONFIG_HOME: isolatedHome,
      ...(process.env.DISPLAY && { DISPLAY: process.env.DISPLAY }), ...(process.env.XAUTHORITY && { XAUTHORITY: process.env.XAUTHORITY }) } }),
    args: ['--no-first-run', '--no-default-browser-check', ...(isolatedHome ? [
      '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
      '--disable-quic', '--disable-sync', '--disable-component-update', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
      '--password-store=basic', '--use-mock-keychain',
    ] : [])],
  });
  const pid = server.process().pid;
  log(`Chromium PID ${pid} (${executablePath})`);
  const browser = await chromium.connect(server.wsEndpoint());
  return { browser, server, pid };
}
