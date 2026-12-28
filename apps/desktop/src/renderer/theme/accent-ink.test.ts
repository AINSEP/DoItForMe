/// <reference types="vite/client" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { chromium } from 'playwright-core';
import { difmAdminTheme, installDifmTheme } from './difm-theme.ts';

const renderer = resolve(import.meta.dirname, '..');

/** The package stylesheets styles.css imports. A new one fails the test until it is listed. */
const packaged: Readonly<Record<string, string>> = {
  '@jini-ai/ui/styles/variables.css': import.meta.resolve('@jini-ai/ui/styles/variables.css'),
  '@jini-ai/ui/admin-widgets.css': import.meta.resolve('@jini-ai/ui/admin-widgets.css'),
  '@jini-ai/ui-kit/react/native/styles.css': import.meta.resolve('@jini-ai/ui-kit/react/native/styles.css'),
};

/** The stylesheet with its imports inlined, in the order the renderer loads them. */
function stylesheet(file: string, seen = new Set<string>()): string {
  if (seen.has(file)) return '';
  seen.add(file);
  return readFileSync(file, 'utf8').replace(/^@import '([^']+)';$/gmu, (_, target: string) => {
    if (target.startsWith('.')) return stylesheet(resolve(dirname(file), target), seen);
    // Font files do not take part in colours.
    if (target.startsWith('@fontsource')) return '';
    assert.ok(packaged[target], target);
    return stylesheet(fileURLToPath(packaged[target]), seen);
  });
}

/** The attributes and variables the app puts on <html> when it installs the theme. */
function themedRoot(theme: 'light' | 'dark') {
  const dom = new JSDOM(`<html data-theme="${theme}"><head></head><body></body></html>`);
  const globals = { document: dom.window.document, MutationObserver: dom.window.MutationObserver };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  try {
    installDifmTheme({ root: dom.window.document.documentElement });
    const { documentElement, head } = dom.window.document;
    return { attributes: [...documentElement.attributes].map(({ name, value }) => [name, value] as const), head: head.innerHTML };
  } finally {
    for (const key of Object.keys(globals)) {
      const original = previous[key];
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

function contrast(first: string, second: string) {
  const luminance = (colour: string) => {
    // Chromium writes a mixed colour as color(srgb …) with channels from 0 to 1, and a plain one as rgb().
    const scale = colour.startsWith('color(srgb') ? 1 : 255;
    const [r, g, b] = colour.match(/\d+(\.\d+)?/gu)!.slice(0, 3).map((part) => {
      const channel = Number(part) / scale;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

test('the theme gives the yellow fill black ink in both schemes', () => {
  for (const scheme of ['light', 'dark'] as const) {
    assert.deepEqual([difmAdminTheme[scheme]!.primary, difmAdminTheme[scheme]!.primaryInk], ['#ffc629', '#000000'], scheme);
  }
});

test('the notification badge and the Import files button compute to readable black on yellow', async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  t.after(() => browser.close());
  const css = stylesheet(resolve(renderer, 'styles.css'))
    + stylesheet(resolve(renderer, '../../../../features/messaging-notify/src/react/notifications/notifications.css'));
  const page = await browser.newPage();
  for (const scheme of ['light', 'dark'] as const) {
    const root = themedRoot(scheme);
    await page.mouse.move(0, 700);
    await page.setContent(`<head>${root.head}</head><body>
      <div class="difm-notification-bell"><button><span class="difm-notification-badge">3</span></button></div>
      <button class="difm-button is-primary">Import files</button></body>`);
    await page.evaluate((attributes) => {
      for (const [name, value] of attributes) document.documentElement.setAttribute(name!, value!);
    }, root.attributes);
    await page.addStyleTag({ content: css + '*, *::before, *::after { transition: none !important; }' });
    const colours = (selector: string) => page.locator(selector).evaluate((node) => {
      const style = getComputedStyle(node);
      return { ink: style.color, fill: style.backgroundColor };
    });
    for (const selector of ['.difm-notification-badge', '.difm-button.is-primary']) {
      const { ink, fill } = await colours(selector);
      assert.deepEqual({ ink, fill }, { ink: 'rgb(0, 0, 0)', fill: 'rgb(255, 198, 41)' }, `${scheme} ${selector}`);
      assert.ok(contrast(ink, fill) >= 4.5, `${scheme} ${selector}: ${contrast(ink, fill)}`);
    }
    await page.hover('.difm-button.is-primary');
    const hovered = await colours('.difm-button.is-primary');
    assert.equal(hovered.ink, 'rgb(0, 0, 0)', `${scheme} hover`);
    assert.ok(contrast(hovered.ink, hovered.fill) >= 4.5, `${scheme} hover: ${contrast(hovered.ink, hovered.fill)}`);
  }
});
