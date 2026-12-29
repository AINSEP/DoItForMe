import type { ApprovalSubject } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import type { FederationDeps } from '@jini-ai/mcp/federation';
import type { TrashActor } from '../core/ports.ts';

export type { AskChatApproval, PluginSecretRefs, VaultStatusUse, VaultScopedWrites } from '../core/ports.ts';
type Confirm = NonNullable<FederationDeps['confirmCall']>;
type Review = Parameters<Confirm>[0];
export type ConfirmExternal = (copy: { label: string; confirmation: string }) => (input: {
  context: Pick<Review['context'], 'signal' | 'onApprovalStateChange'> & { run?: { id: string } };
  request: Pick<Review['request'], 'arguments' | 'remoteName'> & Partial<Pick<Review['request'], 'destructive'>> & { approvalSubject?: ApprovalSubject };
}) => ReturnType<Confirm>;
export type TrashStorage = {
  live(collection: string, recordId: string): string;
  initialize(db: DatabaseSync): void;
};
type Collection = {
  title: string; kind: string; key?: string; slug?: string; where?: string; changed?: () => void; ownerOnlyRestore?: boolean;
  remove?: (id: string) => void; restore?: (id: string) => void; beforePurge?: (id: string) => void;
};
type Snapshot = {
  columns: readonly string[]; key: string;
  details: (row: Record<string, unknown>) => { title: string; kind: string; slug?: string };
  conflict: string; changed?: () => void;
};
export type TrashService = Pick<TrashStorage, 'live'> & {
  move(collection: string, ids: readonly string[], actor: TrashActor, verify?: () => void): void;
  registerTable(collection: string, db: DatabaseSync, table: string, options: Collection): void;
  registerSnapshot(collection: string, db: DatabaseSync, table: string, options: Snapshot): void;
};
