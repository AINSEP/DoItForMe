export type AdminFailure = (failure: { operation: string; error: unknown }) => unknown;

export type AdminValues = { read: (input: { key: string }) => unknown; set: (input: { key: string; value: unknown }) => unknown };
export type AdminCaller = import('@difm/commands').Caller & { timeZone?: string };
export interface BackupPort {
  list(): Promise<import('@difm/contracts').BackupIndex>;
  create(passphrase?: string): Promise<import('@difm/contracts').BackupRecord>;
  schedule(input: import('@difm/contracts').BackupInterval | import('@difm/contracts').BackupScheduleUpdate): Promise<void>;
  download(id: string, target: string): Promise<void>;
  restore(input: { id?: string; file?: string; passphrase?: string }): Promise<boolean>;
  cancelRestore(): Promise<void>;
}

export interface RecordsPort {
  get(id: string): import('@difm/contracts').CollectionSchema;
  list(): { id: string; schema: import('@difm/contracts').CollectionSchema }[];
  create(input: import('@difm/contracts').CollectionSchema): string;
  transaction<T>(apply: () => T): T;
  query(input: import('@difm/contracts').CollectionQuery): import('@difm/contracts').CollectionSnapshot | import('@difm/contracts').RecordValues[string][][];
  write(collection: string, input: import('@difm/contracts').RecordMutation): void;
  /** One row, to name it on an approval card, and whether undoing its last change would remove it. */
  row(collection: string, id: string): { values: import('@difm/contracts').RecordValues | null; revision: number; undoRemoves: boolean } | undefined;
}
