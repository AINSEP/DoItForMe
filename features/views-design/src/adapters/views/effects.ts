import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { simulationInput, type EffectReceipt, type SimulationInput } from '@difm/contracts';
import type { ViewTarget } from '@difm/contracts';
import type { EffectRecord, PageEffectRepository } from '../../core/effects.ts';
import { viewFailureCopy } from '../../core/errors.ts';
import type { ViewFailure } from '../../core/ports.ts';

export const simulation = 'effect.simulate';
export type EffectOrigin = ({ kind: 'view'; node: string; slot: 'action' | 'onChange' } & ViewTarget) |
  { kind: 'plugin'; contribution: string; mount: string };

const actor = 'desktop-operator';
const expiry = 5 * 60_000;
const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const describe = (origin: EffectOrigin) => origin.kind === 'plugin' ? origin.contribution : `Page ${origin.id} / ${origin.node}`;

type Row = EffectRecord;
type Decision = { id: string; digest: string; approve: boolean };

function receipt({ payload, origin, ...row }: Row): EffectReceipt {
  return { ...row, origin: describe(JSON.parse(origin) as EffectOrigin), command: simulation, actor, payload: simulationInput.parse(JSON.parse(payload)) };
}

function statements(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS page_effect_receipts (
    id TEXT PRIMARY KEY, digest TEXT NOT NULL, fingerprint TEXT NOT NULL, payload TEXT NOT NULL, origin TEXT NOT NULL,
    created INTEGER NOT NULL, expires INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending', 'declined', 'unknown', 'applied'))
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS page_effect_unknown_payload ON page_effect_receipts(fingerprint) WHERE status = 'unknown';`);
  return {
    put: db.prepare("INSERT INTO page_effect_receipts VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')"),
    get: db.prepare('SELECT * FROM page_effect_receipts WHERE id = ?'),
    unknown: db.prepare("SELECT * FROM page_effect_receipts WHERE fingerprint = ? AND status = 'unknown'"),
    declare: db.prepare("UPDATE page_effect_receipts SET status = ? WHERE id = ? AND digest = ? AND status = 'pending'"),
    finish: db.prepare("UPDATE page_effect_receipts SET status = 'applied' WHERE id = ? AND status = 'unknown'"),
    expire: db.prepare("DELETE FROM page_effect_receipts WHERE status = 'pending' AND expires <= ?"),
  };
}

export function openPageEffectRepository(db: DatabaseSync): PageEffectRepository {
  const sql = statements(db);
  return {
    get: (id) => sql.get.get(id) as Row | undefined,
    findUnknown: (fingerprint) => sql.unknown.get(fingerprint) as Row | undefined,
    put: ({ id, digest, fingerprint, payload, origin, created, expires }) =>
      { sql.put.run(id, digest, fingerprint, payload, origin, created, expires); },
    decide: (status, id, digest) => {
      try { return Boolean(sql.declare.run(status, id, digest).changes); }
      catch (error) {
        if ((error as { errcode?: number }).errcode === 2067) throw new Error(viewFailureCopy.receiptUnknown, { cause: error });
        throw error;
      }
    },
    finish: (id) => { sql.finish.run(id); },
    expire: (now) => { sql.expire.run(now); },
  };
}

export function bindPageEffects(db: DatabaseSync, provider: EffectProvider, report?: ViewFailure) {
  return createPageEffects(openPageEffectRepository(db), provider, report);
}

type EffectProvider = (payload: SimulationInput, receiptId: string) => Promise<void>;
export function createPageEffects(repository: PageEffectRepository, provider: EffectProvider, report?: ViewFailure) {
  const read = (id: string) => {
    const row = repository.get(id);
    if (!row) throw new Error('This approval is unavailable.');
    return row;
  };
  return {
    prepare: (origin: EffectOrigin, input: unknown) => {
      const payload = simulationInput.parse(input);
      const fingerprint = hash([actor, simulation, payload.destination, payload.message]);
      const existing = repository.findUnknown(fingerprint);
      if (existing) return receipt(existing);
      const id = randomUUID();
      const now = Date.now();
      const digest = hash([id, actor, simulation, origin, payload, now + expiry]);
      repository.expire(now);
      repository.put({ id, digest, fingerprint, payload: JSON.stringify(payload), origin: JSON.stringify(origin), created: now, expires: now + expiry, status: 'pending' });
      return receipt(read(id));
    },
    decide: async ({ id, digest, approve }: Decision, authorize: (origin: EffectOrigin) => void) => {
      const row = read(id);
      if (row.digest !== digest) throw new Error('The approval does not match the reviewed payload.');
      if (row.status !== 'pending') return receipt(row);
      if (row.expires <= Date.now()) throw new Error('The approval expired. Open a new review.');
      if (approve) authorize(JSON.parse(row.origin) as EffectOrigin);
      const status = approve ? 'unknown' : 'declined';
      if (!repository.decide(status, id, digest)) return receipt(read(id));
      if (approve) {
        const { payload } = receipt(row);
        try { await provider(payload, id); }
        catch (error) {
          report?.({ operation: 'views.effect.provider', error });
          return receipt(read(id));
        }
        repository.finish(id);
      }
      return receipt(read(id));
    },
  };
}

