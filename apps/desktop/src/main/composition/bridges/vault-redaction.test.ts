import { createDispatcher } from '../diagnostics/dispatcher.ts';
import { makeReporter } from '../diagnostics/reporter.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { exactRedactable } from '@difm/contracts';
import { forgetSecret, redactSecrets, rememberSecret } from '../../../contracts/redaction.ts';
import { createTrashService } from './admin-storage.ts';
import { createDesktopSecrets } from './vault-runtime.ts';

const shown = (value: string) => redactSecrets({ input: `reply: ${value}` }) === `reply: ${value}`;
const settle = () => new Promise((resolve) => setImmediate(resolve));

function vault(t: { after(fn: () => void): void }) {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-vault-redaction-'));
  const db = new DatabaseSync(':memory:');
  t.after(() => { db.close(); rmSync(userData, { recursive: true, force: true }); });
  const trash = createTrashService({ db, retention: () => 30, changed: () => {} });
  const secrets = createDesktopSecrets({ db, file: ':memory:', userData, env: {}, trash });
  return { secrets, trash };
}

void test('a 2-letter saved value never hides ordinary words', () => {
  rememberSecret('ad', 'fixture-short');
  rememberSecret('ad');
  assert.equal(redactSecrets({ input: 'I added the to-do and I’ll add it again.' }), 'I added the to-do and I’ll add it again.');
  for (const value of ['ad', 'asdf', 'Jordan', 'Password', 'abcdefghijk']) assert.equal(exactRedactable(value), false, value);
  for (const value of ['abcdefghijkl', 'hunter-22', 'x!z9-long']) assert.equal(exactRedactable(value), true, value);
  forgetSecret('fixture-short');
});

void test('Redact in chat is off by default and the toggle decides exact redaction', async (t) => {
  const { secrets } = vault(t);
  const id = await secrets.create({ label: 'Studio token', value: 'fake-studio-4821' });
  const [row] = await secrets.inventory();
  assert.equal(row?.id, id);
  assert.equal(row?.redactable, true);
  assert.equal(row?.meta['redactInChat'], undefined);
  assert.ok(shown('fake-studio-4821'), 'a new secret is not redacted until its toggle is on');

  await secrets.setRedactInChat({ id, expectedRevision: row!.revision, on: true });
  assert.ok(!shown('fake-studio-4821'));
  const [on] = await secrets.inventory();
  assert.equal(on?.meta['redactInChat'], true);

  await secrets.rotate({ id, expectedRevision: on!.revision, value: 'fake-studio-9930' });
  assert.ok(shown('fake-studio-4821'), 'rotation forgets the old value');
  assert.ok(!shown('fake-studio-9930'), 'rotation keeps the toggle for the new value');

  const [rotated] = await secrets.inventory();
  await secrets.setRedactInChat({ id, expectedRevision: rotated!.revision, on: false });
  assert.ok(shown('fake-studio-9930'));
});

void test('a value too short to hide cannot be turned on', async (t) => {
  const { secrets } = vault(t);
  const id = await secrets.create({ label: 'Short one', value: 'ad' });
  const [row] = await secrets.inventory();
  assert.equal(row?.redactable, false);
  await assert.rejects(secrets.setRedactInChat({ id, expectedRevision: row!.revision, on: true }), /Too short to hide in chat/u);
  assert.equal(redactSecrets({ input: 'I added it' }), 'I added it');
});

void test('save, then Trash: the value no longer redacts; restore brings it back', async (t) => {
  const { secrets, trash } = vault(t);
  const id = await secrets.create({ label: 'Trash fixture', value: 'fake-trash-7781' });
  const [row] = await secrets.inventory();
  await secrets.setRedactInChat({ id, expectedRevision: row!.revision, on: true });
  assert.ok(!shown('fake-trash-7781'));
  const [current] = await secrets.inventory();
  assert.equal(await secrets.delete({ id, expectedRevision: current!.revision }), true);
  assert.ok(shown('fake-trash-7781'), 'a secret in Trash must not keep redacting');

  await secrets.loadRedactionSecrets();
  assert.ok(shown('fake-trash-7781'), 'startup priming skips rows in Trash');

  const [item] = trash.list();
  assert.deepEqual(trash.restore([item!.id]).failed, []);
  await settle();
  assert.ok(!shown('fake-trash-7781'), 'restore re-remembers a secret whose toggle is on');
});

void test('website passwords start unhidden, the toggle hides them, and Trash stops it', async (t) => {
  const { secrets } = vault(t);
  const [id] = await secrets.logins.save([{ name: 'Fixture', url: 'https://fixture.example', extraOrigins: [], username: 'owner',
    password: 'fake-login-5532', note: '' }]);
  assert.ok(shown('fake-login-5532'), 'Redact in chat is off by default for website passwords');
  const row = () => secrets.logins.entries().then((rows) => rows.find(({ summary }) => summary.id === id)!.summary);
  assert.equal((await row()).redactInChat, false);
  assert.equal((await row()).redactable, true);
  await secrets.logins.setRedactInChat({ id: id!, on: true });
  assert.ok(!shown('fake-login-5532'));
  assert.equal((await row()).redactInChat, true);
  // Editing keeps the toggle.
  await secrets.logins.save([{ version: { id: id!, expectedRevision: secrets.logins.revision(id!) as number },
    name: 'Fixture', url: 'https://fixture.example', extraOrigins: [], username: 'owner', password: 'fake-login-7781', note: '' }]);
  assert.ok(!shown('fake-login-7781'));
  assert.ok(shown('fake-login-5532'), 'the old password is forgotten');
  assert.equal((await row()).redactInChat, true);
  await secrets.logins.remove({ id: id!, expectedRevision: secrets.logins.revision(id!) as number });
  assert.ok(shown('fake-login-7781'));
  await secrets.logins.primeRedaction();
  assert.ok(shown('fake-login-7781'));
});

void test('a short website password cannot be hidden', async (t) => {
  const { secrets } = vault(t);
  const [id] = await secrets.logins.save([{ name: '', url: 'https://short.example', extraOrigins: [], username: 'ad',
    password: 'Jordan', note: '' }]);
  await assert.rejects(secrets.logins.setRedactInChat({ id: id!, on: true }), /Too short to hide in chat/);
  assert.ok(shown('Jordan'));
});

void test('a stale rotation crosses dispatch as an actionable vault refusal', async (t) => {
  const { secrets } = vault(t);
  const dispatch = createDispatcher(makeReporter({ ports: {}, version: 'test', persist: () => {} }));
  const id = await secrets.create({ label: 'Rotation', value: 'fixture-token-001' });
  await secrets.rotate({ id, expectedRevision: 1, value: 'fixture-token-002' });
  await assert.rejects(dispatch('secrets.rotate', () => secrets.rotate({ id, expectedRevision: 1, value: 'fixture-token-003' })),
    /\[DIFM_VAULT_CHANGED\] The credential changed\. Reopen the latest version\./u);
});
