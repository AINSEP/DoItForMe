import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { verifyEventSignature } from '@difm/tasks/adapters';
import { activeEventKeys, bindEventLinkVault } from './vault-event-links.ts';

void test('the previous secret verifies during overlap and expires at the deadline', () => {
  const body = Buffer.from('{}');
  const previous = 'previous-fixture';
  const signature = 'sha256=' + createHmac('sha256', previous).update(body).digest('hex');
  const state = { current: 'current-fixture', previous: [{ secret: previous, expiresAt: 100 }] };
  const verify = (now: number) => verifyEventSignature({ profile: 'github', body,
    proof: { github: { signature } }, keys: activeEventKeys(state, 'github', now), now });
  assert.ok(verify(99));
  assert.equal(verify(100), undefined);
});

void test('an encrypted signing secret can be revealed once and rotated without another reveal of the old secret', async (t) => {
  const userData = mkdtempSync(join(tmpdir(), 'event-link-vault-'));
  let clock = 100;
  const vault = bindEventLinkVault({ userData, now: () => clock });
  t.after(() => { vault.close(); rmSync(userData, { recursive: true, force: true }); });
  const id = randomUUID();
  await vault.create(id, 'standard');
  const first = await vault.reveal(id);
  assert.ok(first?.startsWith('whsec_'));
  assert.ok(await vault.reveal(id) === undefined);
  await vault.replace(id, 'standard', false);
  assert.deepEqual(await vault.status(id), { unseen: true, overlap: true });
  assert.equal((await vault.keys({ id, profile: 'standard' })).length, 2);
  clock += 24 * 60 * 60 * 1000;
  assert.equal((await vault.keys({ id, profile: 'standard' })).length, 1);
  assert.ok(await vault.reveal(id) !== first);
  assert.ok(await vault.reveal(id) === undefined);
});
