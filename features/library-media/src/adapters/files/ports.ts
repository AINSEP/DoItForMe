import type { DatabaseSync } from 'node:sqlite';
import type { Caller, Command } from '@difm/commands';
import type { ChatFailureReporter, WorkspaceContext } from '@difm/contracts';

export type FilesDatabase = Pick<DatabaseSync, 'prepare'>;
export type FilesTransaction = (work: () => void) => void;
export type FilesRegistry<C extends Caller> = { register: (command: Command<C>) => void };
export type FilesReporter = ChatFailureReporter;
export type FilesTurnScope = {
  workspace?: Pick<WorkspaceContext, 'viewer'>;
  activeFileIds?: readonly string[];
  approvedFileIds?: readonly string[];
};
export type FileRenames = {
  renameBoard: (input: { id: string; title: string }) => Promise<unknown>;
  readDeck: (id: string) => Promise<{ revision: number }>;
  renameDeck: (input: { id: string; revision: number; title: string }) => Promise<unknown>;
};
