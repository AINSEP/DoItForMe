import { openChatDatabase, type ChatDatabasePorts } from './composition/bridges/chat-adapters.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';
import { initializeTrash, liveRecord, isBrowserTool } from './composition/bridges/admin-storage.ts';
import type { PluginPackages } from './composition/bridges/extensions-adapters.ts';
import type { ChatFailureReporter } from '@difm/contracts';

export function createChatDatabase({ userData, packages, report, diagnostics }: {
  userData: string; packages?: PluginPackages; report?: ChatFailureReporter;
  diagnostics?: NonNullable<Parameters<typeof openDesktopDatabase>[1]>['diagnostics'];
}): ChatDatabasePorts {
  const { db, file } = openDesktopDatabase({ userData, name: 'chats.db' }, { diagnostics });
  const upgrades = () => packages?.list().flatMap(({ bundled, contributions }) => bundled ? contributions?.surfaceUpgrades ?? [] : []) ?? [];
  return openChatDatabase({ userData, db, client: sqliteClient({ db, file }), upgrades, liveChat: liveRecord('chat', 'ai_chats.id'),
    isBrowserTool, initializeTrash, sqliteTransaction, report });
}
export type { ChatDatabasePorts };
