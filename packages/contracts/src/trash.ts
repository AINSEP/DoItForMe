export const TRASH_CHANNELS = { request: 'difm:trash:request', changed: 'difm:trash:changed' } as const;

export const trashRetentionOptions = [7, 30, 60, 90, 'never'] as const;
export type TrashRetention = typeof trashRetentionOptions[number];

export type TrashActor = { actor: 'user' | 'agent' | 'system'; turn?: string; operationId?: string };
export type TrashItem = {
  id: string; recordId: string; slug: string | null; kind: string; title: string;
  deletedAt: number; deletedBy: TrashActor; purgeAt: number | null; daysLeft: number | null;
};
export type TrashAudit = { id: string; recordId: string; kind: string; deletedAt: number; deletedBy: TrashActor };
export type TrashResult = { completed: string[]; failed: { id: string; message: string }[] };
export type TrashFilter = { query?: string; kind?: string; deletedAfter?: string; deletedBefore?: string; deletedDay?: 'today' | 'yesterday'; timeZone?: string };

export interface TrashBridge {
  list: () => Promise<TrashItem[]>;
  retention: () => Promise<TrashRetention>;
  setRetention: (input: { days: TrashRetention }) => Promise<TrashRetention>;
  restore: (input: { ids: string[] }) => Promise<TrashResult>;
  purge: (input: { ids: string[] }) => Promise<TrashResult>;
  empty: () => Promise<TrashResult>;
  audit: (input: { id: string }) => Promise<TrashAudit | null>;
  onChanged: (input: { listener: () => void }) => () => void;
}

/** Collection expressions and lifecycle actions supplied by the adapter that owns the table. */
export type TrashTableOptions = {
  title: string; kind: string; key?: string; slug?: string; where?: string; changed?: () => void; ownerOnlyRestore?: boolean;
  remove?: (id: string) => void;
  restore?: (id: string) => void;
  beforePurge?: (id: string) => void;
};
export type TrashTableRegistrar = (collection: string, table: string, options: TrashTableOptions) => void;
