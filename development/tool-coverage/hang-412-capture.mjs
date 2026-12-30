// Temporary evidence capture for the #412 chat hang. Inert unless DIFM_HANG_EVIDENCE names a folder.
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const secretKey = /authorization|token|secret|cookie|api[-_]?key/iu;
export const scrub = (value) => JSON.stringify(value, (key, entry) => (secretKey.test(key) && typeof entry === 'string' ? '[removed]' : entry))
  ?.replace(/Bearer [\w.~+/=-]+/gu, 'Bearer [removed]');

export function append(file, value) {
  appendFileSync(file, scrub({ at: new Date().toISOString(), ...value }) + '\n');
}

export function watchPage(page, root) {
  const file = join(root, 'hang-browser.jsonl');
  const path = (url) => { const { pathname } = new URL(url); return pathname; };
  page.on('console', (message) => append(file, { console: message.type(), text: message.text().slice(0, 600) }));
  page.on('pageerror', (error) => append(file, { pageerror: String(error).slice(0, 600) }));
  const chat = (request) => /ag-ui|chat|rpc/iu.test(path(request.url()));
  const note = (phase, request, extra = {}) => chat(request)
    && append(file, { phase, method: request.method(), path: path(request.url()), body: request.postData()?.slice(0, 500), ...extra });
  page.on('request', (request) => note('request', request));
  page.on('response', (response) => note('response', response.request(), { status: response.status() }));
  page.on('requestfinished', (request) => note('finished', request));
  page.on('requestfailed', (request) => note('failed', request, { failure: request.failure()?.errorText }));
}

export function keep(root) {
  const out = process.env.DIFM_HANG_EVIDENCE;
  if (!out) return;
  mkdirSync(out, { recursive: true });
  for (const name of readdirSync(root)) if (name.startsWith('hang-')) cpSync(join(root, name), join(out, name));
  for (const name of ['diagnostics-errors.json', 'trace.sqlite', 'trace.sqlite-wal']) {
    if (existsSync(join(root, 'data', name))) cpSync(join(root, 'data', name), join(out, name));
  }
}
