import assert from 'node:assert/strict';
import { test } from 'node:test';
import { operationError, shellEs } from '@difm/contracts';

const fallback = 'Could not save the page.';
const offline = 'Could not connect. Check your connection and try again.';
const slow = 'This took too long. Try again.';
const files = 'The file could not be read or saved. Check that it still exists and that the disk has free space, then try again.';

const raw: [string, string][] = [
  ['Failed to fetch', offline],
  ['NetworkError when attempting to fetch resource.', offline],
  ["Error invoking remote method 'views:request': TypeError: fetch failed", offline],
  ['connect ECONNREFUSED 127.0.0.1:11434', offline],
  ['The operation was aborted due to timeout', slow],
  ['signal timed out', slow],
  ['The user aborted a request.', fallback],
  ['This operation was aborted', fallback],
  ['The operation was aborted.', fallback],
  ['signal is aborted without reason', fallback],
  ["Error invoking remote method 'files:run': Error: ENOENT: no such file or directory, open '/tmp/a'", files],
  ["Cannot read properties of undefined (reading 'id')", fallback],
  ['items.map is not a function', fallback],
  ['Unexpected token < in JSON at position 0', fallback],
  ['UNIQUE constraint failed: views.id', fallback],
  ['[\n  {\n    "code": "invalid_type"\n  }\n]', fallback],
  ['HTTP 500', fallback],
  ['reply was never sent', fallback],
];

test('raw browser, system and bridge text becomes plain words and reaches the log', (context) => {
  const warn = context.mock.method(console, 'warn', () => {});
  for (const [message, shown] of raw) assert.equal(operationError({ error: new Error(message), fallback }), shown, message);
  assert.deepEqual(warn.mock.calls.map((call) => call.arguments[0]), raw.map(() => fallback));
  assert.equal(warn.mock.calls[0]?.arguments[1], 'Failed to fetch');
});

test('messages this app wrote come through unchanged', (context) => {
  const warn = context.mock.method(console, 'warn', () => {});
  const own = ['Choose a PNG or JPEG image up to 5 MB.', 'Gmail returned HTTP 429.', 'This draft changed. Review the current version.',
    'The connection to AINSEP timed out. Reopen the extension.', 'The file is not defined as a spreadsheet.'];
  for (const message of own) assert.equal(operationError({ error: new Error(message), fallback }), message);
  assert.equal(operationError({ error: new Error("Error text"), fallback }), 'Error text');
  assert.equal(operationError({ error: new Error("Error invoking remote method 'a:b': Error: Name the page first."), fallback }), 'Name the page first.');
  assert.equal(warn.mock.callCount(), 0);
});

test('an input refusal loses the internal operation name and keeps its reason', (context) => {
  const warn = context.mock.method(console, 'warn', () => {});
  const refusals: [string, string][] = [
    ['Cannot run operation sample.read. Choose a sample.', 'Choose a sample.'],
    ['[DIFM_INPUT] Cannot run operation sample.read. Choose a sample.', 'Choose a sample.'],
    ["Error invoking remote method 'a:b': Error: [DIFM_INPUT] Cannot run operation packages.set-overlay_v2. Name the page first.", 'Name the page first.'],
    ['Cannot run operation install. Version 2.0 is required.', 'Version 2.0 is required.'],
    ['Cannot run operation plugins.install. e.g. pick a folder.', 'e.g. pick a folder.'],
    ['Cannot run operation files.read. ENOENT: no such file or directory', files],
    ['Cannot run operation files.read. ', fallback],
  ];
  for (const [message, shown] of refusals) assert.equal(operationError({ error: new Error(message), fallback }), shown, message);
  assert.equal(warn.mock.callCount(), 1);
});

test('other codes, and the input code without the operation phrase, stay as they are', () => {
  const kept = ['[DIFM_VAULT_CHANGED] Cannot run operation secrets.save. Reload the vault.', '[DIFM_INPUT] Choose a sample.',
    '[DIFM_NOT_FOUND] Cannot run operation sample.read. Choose a sample.', 'You cannot run operation sample.read. Ask first.'];
  for (const message of kept) assert.equal(operationError({ error: new Error(message), fallback }), message);
});

test('a missing message or a thrown non-error shows what failed', () => {
  assert.equal(operationError({ error: new Error(''), fallback }), fallback);
  assert.equal(operationError({ error: 'boom', fallback }), fallback);
});

test('the new messages have Spanish text', () => {
  for (const key of [offline, slow, files]) assert.ok(Object.hasOwn(shellEs, key), key);
});
