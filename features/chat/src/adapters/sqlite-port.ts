import type { DatabaseSync } from 'node:sqlite';
export type ChatSqliteTransaction = (input: { db: DatabaseSync; work: () => void }) => void;
