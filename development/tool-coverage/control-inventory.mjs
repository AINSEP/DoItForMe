import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DIFM_PANELS, customPanel, readWorkspaceContext, sectionsFor, viewsPanel } from '@difm/contracts';
import { FAKE_SPEECH_RECOGNITION_SCRIPT } from '@jini-ai/voice/testing';
import { routeOfUrl, visitRoute } from '../../evals/lib/route-url.mjs';
import { publish } from './artifacts.mjs';
import { createFixture } from './fixture.mjs';

const roles = new Set([
  'alertdialog', 'button', 'checkbox', 'combobox', 'dialog', 'gridcell', 'link', 'listbox',
  'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'radio',
  'searchbox', 'slider', 'spinbutton', 'switch', 'tab', 'textbox', 'treeitem',
]);

function controls(nodes) {
  const rows = [];
  for (const { children, ...node } of nodes) {
    if (roles.has(node.role)) rows.push(node);
    if (children) rows.push(...controls(children));
  }
  return rows;
}

async function routesFor(page) {
  const routes = new Set(['/', '/tasks?panel=references', '/tasks?layout=board', '/tasks?view=needs-you', '/files?all=1']);
  for (const panel of [...DIFM_PANELS, viewsPanel, customPanel]) {
    const path = panel.path ?? '/' + panel.id;
    routes.add(path);
    const context = readWorkspaceContext(path);
    if (context) for (const tab of sectionsFor(context.page)) routes.add('/' + panel.id + '?tab=' + tab);
  }
  const links = await page.locator('#difm-sidebar a[href^="/"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')));
  for (const href of links) routes.add(href);
  return routes;
}

// The shell updates the URL before lazy pages mount. Capture the settled accessible tree.
async function snapshot(page) {
  let previous;
  for (let attempt = 0; attempt < 12; attempt++) {
    const rows = controls(await page.ariaSnapshotJSON());
    const current = JSON.stringify(rows);
    if (attempt >= 4 && rows.length && current === previous) return rows;
    previous = current;
    await page.waitForTimeout(250);
  }
  throw new Error('Control list did not settle');
}

export async function inventory(page, directory) {
  const pages = [];
  const failures = [];
  const signals = [];
  page.on('pageerror', (error) => signals.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') signals.push(message.text());
  });
  page.on('requestfailed', (request) => signals.push([routeOfUrl(request.url()), request.failure()?.errorText]));
  page.on('response', (response) => {
    if (response.status() >= 400) signals.push([routeOfUrl(response.url()), response.status()]);
  });
  for (const route of await routesFor(page)) {
    try {
      await visitRoute({ page, route });
      const rows = await snapshot(page);
      const keys = await page.locator('[aria-keyshortcuts]:visible').evaluateAll((nodes) =>
        nodes.map((node) => ({ name: node.getAttribute('aria-label'), keys: node.getAttribute('aria-keyshortcuts') })));
      pages.push({ route, actual: routeOfUrl(page.url()), rows, keys, signals: signals.splice(0) });
    } catch (error) {
      pages.push({ route, error: error.message, signals: signals.splice(0) });
      failures.push(error);
    }
  }
  await publish(join(directory, 'controls.json'), pages);
  if (failures.length) throw new AggregateError(failures, 'Some screens could not be inventoried');
  assert.ok(pages.some(({ rows }) => rows?.some(({ role }) => role === 'textbox')));
  console.log('Recorded', pages.length, 'screens');
}

if (import.meta.main) {
  const directory = '.difm-integration/browser-controls';
  await mkdir(directory, { recursive: true });
  const fixture = await createFixture(directory, 'browser-controls');
  try {
    await fixture.page.addInitScript(FAKE_SPEECH_RECOGNITION_SCRIPT);
    await fixture.page.reload();
    await fixture.page.locator('#difm-sidebar a').first().waitFor();
    await inventory(fixture.page, directory);
  } finally {
    await fixture.close();
  }
}
