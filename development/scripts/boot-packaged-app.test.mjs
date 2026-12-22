import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { bootPackagedApp } from './boot-packaged-app.mjs';

// A stand-in for the app: it serves the same page list the real debugging port does.
const fakeApp = ({ url, crashAfterMs }) => `
  const server = require('node:http').createServer((request, response) =>
    response.end(JSON.stringify([{ type: 'page', url: ${JSON.stringify(url)} }])));
  server.listen(0, '127.0.0.1', () => process.stderr.write('DevTools listening on ws://127.0.0.1:' + server.address().port + '/x\\n'));
  ${crashAfterMs ? `setTimeout(() => process.exit(3), ${crashAfterMs});` : ''}
`;
const boot = (script, timing) => bootPackagedApp({ command: process.execPath, args: ['-e', script, '--'], ...timing });
const page = 'file:///opt/app/dist/renderer/index.html';

test('passes once the app window loads and stays up', async () => {
  await boot(fakeApp({ url: page }), { settleMs: 200 });
});

test('fails when the app exits before its window loads', async () => {
  await assert.rejects(boot('process.exit(1)', { settleMs: 0 }), /stopped before its window loaded \(exit 1\)/u);
});

test('fails when the app crashes right after its window loads', async () => {
  await assert.rejects(boot(fakeApp({ url: page, crashAfterMs: 1_500 }), { settleMs: 3_000 }), /stopped after its window loaded \(exit 3\)/u);
});

test('fails when the app never shows its window', async () => {
  await assert.rejects(boot(fakeApp({ url: 'about:blank' }), { timeoutMs: 500 }), /No app window/u);
});

test('deletes the profile even when the app left read-only folders in it', async (context) => {
  const notes = await mkdtemp(path.join(tmpdir(), 'difm-boot-test-'));
  context.after(() => rm(notes, { recursive: true, force: true }));
  const note = path.join(notes, 'profile.txt');
  const readOnlyPlugin = `
    const fs = require('node:fs');
    const profile = process.argv.find((arg) => arg.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
    fs.mkdirSync(profile + '/plugins/one', { recursive: true });
    fs.writeFileSync(profile + '/plugins/one/catalog.mjs', '');
    fs.chmodSync(profile + '/plugins/one', 0o555);
    fs.writeFileSync(${JSON.stringify(note)}, profile);
  `;
  await boot(readOnlyPlugin + fakeApp({ url: page }), { settleMs: 200 });
  const profile = await readFile(note, 'utf8');
  assert.match(profile, /difm-boot-/u);
  assert.equal(existsSync(profile), false);
});
