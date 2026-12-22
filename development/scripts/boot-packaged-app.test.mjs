import assert from 'node:assert/strict';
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
