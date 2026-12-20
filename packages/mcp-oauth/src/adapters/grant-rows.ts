import { transaction } from '@difm/storage/transaction';
import type { DatabaseSync } from 'node:sqlite';
import type { SealedSecret } from '@jini-ai/core/contracts/vault';
import type { GrantKey, GrantRevision, HostedGrantSnapshot, StoredGrant } from '@jini-ai/integrations/api-connections';

type SqlRow = { envelope: string; revision: number };
type Runtime = Omit<HostedGrantSnapshot, 'grant'> & {
  schema: 1 | 2;
  empty: boolean;
  state: 'usable' | 'blocked' | 'in-flight';
  revision: GrantRevision;
};

// Bindings are HTTPS resources or stdio IDs. This namespace is reserved for token-free writer state.
const runtimeKey = (binding: string) => `hosted-grant:${binding}`;
const noLease = { epoch: 0, leaseUntilMs: null, legacyWritesExcluded: true };
const initialRevision = { editVersion: 0, grantRevision: 0 };

function project(row: SqlRow | undefined, runtime: Runtime | undefined): HostedGrantSnapshot {
  const revision = runtime?.revision ?? initialRevision;
  const grantRevision = runtime?.schema === 2 ? revision.grantRevision : Math.max(revision.grantRevision, row?.revision ?? 0);
  const currentRevision = { ...revision, grantRevision };
  const grant = readEnvelope(row, runtime, currentRevision);
  return { ...noLease, ...runtime, grant };
}

function readEnvelope(row: SqlRow | undefined, runtime: Runtime | undefined, revision: GrantRevision): StoredGrant {
  if (!row || runtime?.empty) return { kind: 'empty', revision };
  try {
    return { kind: 'sealed', envelope: JSON.parse(row.envelope) as SealedSecret,
      schema: runtime?.schema ?? 1, state: runtime?.state ?? 'usable', revision };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { kind: 'corrupt', revision };
  }
}

export function createGrantRows(db: Pick<DatabaseSync, 'prepare' | 'exec' | 'isTransaction'>) {
  const select = db.prepare('SELECT envelope, revision FROM mcp_oauth_vault WHERE binding = ?');
  const put = db.prepare(`INSERT INTO mcp_oauth_vault (binding, envelope, revision) VALUES (?, ?, 1)
    ON CONFLICT(binding) DO UPDATE SET envelope = excluded.envelope, revision = revision + 1`);
  const read = (binding: string) => {
    const row = select.get(binding) as SqlRow | undefined;
    const meta = select.get(runtimeKey(binding)) as SqlRow | undefined;
    return project(row, meta && JSON.parse(meta.envelope) as Runtime);
  };
  const write = (binding: string, current: HostedGrantSnapshot, next: HostedGrantSnapshot) => {
    const { grant, epoch, leaseUntilMs, rotationEpoch } = next;
    if (grant.kind === 'corrupt') throw new Error('Invalid hosted grant update.');
    // Keep the physical revision monotonic even if a legacy save returns after clear and re-sign-in.
    if (grant.kind === 'empty' && current.grant.kind !== 'empty') put.run(binding, 'null');
    if (grant.kind === 'sealed' && grant !== current.grant) put.run(binding, JSON.stringify(grant.envelope));
    put.run(runtimeKey(binding), JSON.stringify({
      epoch, leaseUntilMs, rotationEpoch, legacyWritesExcluded: true, revision: grant.revision,
      schema: grant.kind === 'sealed' ? grant.schema : 2, empty: grant.kind === 'empty',
      state: grant.kind === 'sealed' ? grant.state : 'usable',
    } satisfies Runtime));
  };
  const transact = (binding: string, change: (current: HostedGrantSnapshot, now: number) => HostedGrantSnapshot | null) => {
    return transaction(db, () => {
      const current = read(binding);
      const next = change(current, Date.now());
      if (next) write(binding, current, next);
      return Boolean(next);
    });
  };
  return {
    read,
    transaction: {
      read: async ({ server }: GrantKey) => read(server).grant,
      update: async ({ server }: GrantKey, change: Parameters<typeof transact>[1]) => transact(server, change),
    },
    clear(binding: string) {
      transact(binding, (current) => {
        const { editVersion, grantRevision } = current.grant.revision;
        return { ...current, leaseUntilMs: null, rotationEpoch: undefined,
          grant: { kind: 'empty', revision: { editVersion: editVersion + 1, grantRevision: grantRevision + 1 } } };
      });
    },
  };
}
