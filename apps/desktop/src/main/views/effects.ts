import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { simulationInput, type EffectReceipt, type SimulationInput } from '../../contracts/plugin-pages.ts';
import type { ViewTarget } from '../../contracts/views.ts';

export const simulation = 'effect.simulate';
export type EffectOrigin = ({ kind: 'view'; node: string; slot: 'action' | 'onChange' } & ViewTarget) |
  { kind: 'plugin'; contribution: string; mount: string };

const actor = 'desktop-operator';
const expiry = 5 * 60_000;
const hash = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const describe = (origin: EffectOrigin) => origin.kind === 'plugin' ? origin.contribution : `Page ${origin.id} / ${origin.node}`;

type Row = { id: string; digest: string; payload: string; origin: string; created: number; expires: number; status: EffectReceipt['status'] };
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

export function bindPageEffects(db: DatabaseSync, provider: (payload: SimulationInput, receiptId: string) => Promise<void>) {
  const sql = statements(db);
  const read = (id: string) => {
    const row = sql.get.get(id) as Row | undefined;
    if (!row) throw new Error('This approval is unavailable.');
    return row;
  };
  const markDecision = (status: 'unknown' | 'declined', id: string, digest: string) => {
    try { return sql.declare.run(status, id, digest).changes; }
    catch (error) {
      if ((error as { errcode?: number }).errcode === 2067) throw new Error('There is already an Unknown outcome for this payload.');
      throw error;
    }
  };
  return {
    prepare: (origin: EffectOrigin, input: unknown) => {
      const payload = simulationInput.parse(input);
      const fingerprint = hash([actor, simulation, payload.destination, payload.message]);
      const existing = sql.unknown.get(fingerprint) as Row | undefined;
      if (existing) return receipt(existing);
      const id = randomUUID();
      const now = Date.now();
      const digest = hash([id, actor, simulation, origin, payload, now + expiry]);
      sql.expire.run(now);
      sql.put.run(id, digest, fingerprint, JSON.stringify(payload), JSON.stringify(origin), now, now + expiry);
      return receipt(read(id));
    },
    decide: async ({ id, digest, approve }: Decision, authorize: (origin: EffectOrigin) => void) => {
      const row = read(id);
      if (row.digest !== digest) throw new Error('The approval does not match the reviewed payload.');
      if (row.status !== 'pending') return receipt(row);
      if (row.expires <= Date.now()) throw new Error('The approval expired. Open a new review.');
      if (approve) authorize(JSON.parse(row.origin) as EffectOrigin);
      const status = approve ? 'unknown' : 'declined';
      if (!markDecision(status, id, digest)) return receipt(read(id));
      if (approve) {
        const { payload } = receipt(row);
        try { await provider(payload, id); }
        catch { return receipt(read(id)); }
        sql.finish.run(id);
      }
      return receipt(read(id));
    },
  };
}

