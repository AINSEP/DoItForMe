import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createPageEffects, openPageEffectRepository, type EffectOrigin } from '../adapters/views/effects.ts';
import type { EffectRecord, PageEffectRepository } from '../core/effects.ts';

type Fixture = { repository: PageEffectRepository; close(): void };

export function memoryPageEffects(): Fixture {
  const rows = new Map<string, EffectRecord & { fingerprint: string }>();
  function unknown(fingerprint: string) {
    return [...rows.values()].find((row) => row.fingerprint === fingerprint && row.status === 'unknown');
  }
  return {
    repository: {
      get: (id) => { const row = rows.get(id); return row && { ...row }; },
      findUnknown: (fingerprint) => { const row = unknown(fingerprint); return row && { ...row }; },
      put: (row) => { if (rows.has(row.id)) throw new Error('Duplicate receipt.'); rows.set(row.id, { ...row }); },
      decide: (status, id, digest) => {
        const row = rows.get(id);
        if (!row || row.status !== 'pending' || row.digest !== digest) return false;
        if (status === 'unknown' && unknown(row.fingerprint)) throw new Error('There is already an Unknown outcome for this payload.');
        row.status = status;
        return true;
      },
      finish: (id) => { const row = rows.get(id); if (row?.status === 'unknown') row.status = 'applied'; },
      expire: (now) => {
        for (const { id, status, expires } of rows.values()) if (status === 'pending' && expires <= now) rows.delete(id);
      },
    },
    close: () => rows.clear(),
  };
}

export function sqlitePageEffects(path = ':memory:'): Fixture {
  const db = new DatabaseSync(path);
  return { repository: openPageEffectRepository(db), close: () => db.close() };
}

export async function runPageEffectRepositoryContractTests(factory: () => Fixture) {
  const { repository, close } = factory();
  const origin: EffectOrigin = { kind: 'view', id: crypto.randomUUID(), revision: 1, node: 'form', slot: 'action' };
  const authorize = (actual: EffectOrigin) => assert.deepEqual(actual, origin);
  const payload = { destination: 'demo', message: 'Contract example', response: 'acknowledged' as const };
  const decide = (receipt: { id: string; digest: string }, approve: boolean) => ({ id: receipt.id, digest: receipt.digest, approve });
  let sends = 0;
  const errors: string[] = [];
  const service = createPageEffects(repository, async ({ message }) => {
    sends++;
    if (message === 'Unknown example') throw new Error('No acknowledgment');
  }, ({ operation }) => { errors.push(operation); });
  try {
    const declined = service.prepare(origin, payload);
    assert.equal((await service.decide(decide(declined, false), authorize)).status, 'declined');
    assert.equal(sends, 0);
    const pending = service.prepare(origin, payload);
    await assert.rejects(service.decide({ ...decide(pending, true), digest: 'wrong' }, authorize), /reviewed payload/u);
    await assert.rejects(service.decide(decide(pending, true), () => { throw new Error('Stale view'); }), /Stale view/u);
    const applied = await service.decide(decide(pending, true), authorize);
    assert.equal(applied.status, 'applied');
    assert.equal((await service.decide(decide(pending, true), authorize)).status, 'applied');
    assert.equal(sends, 1);
    const uncertain = service.prepare(origin, { ...payload, message: 'Unknown example' });
    assert.equal((await service.decide(decide(uncertain, true), authorize)).status, 'unknown');
    assert.equal(service.prepare(origin, uncertain.payload).id, uncertain.id);
    assert.equal((await service.decide(decide(uncertain, true), authorize)).status, 'unknown');
    assert.equal(sends, 2);
    assert.deepEqual(errors, ['views.effect.provider']);
  } finally { close(); }
}
