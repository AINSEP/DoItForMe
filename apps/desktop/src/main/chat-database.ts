import { openChatDatabase, type ChatDatabasePorts } from './composition/bridges/chat-adapters.ts';
import { openDesktopDatabase, type DatabaseDiagnostics } from './desktop-database.ts';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';
import { initializeTrash, liveRecord, isBrowserTool } from './composition/bridges/admin-storage.ts';
import type { PluginPackages } from './composition/bridges/extensions-adapters.ts';
import type { ChatFailureReporter } from '@difm/contracts';

export function createChatDatabase({ userData, packages, report, diagnostics }: {
  userData: string; packages?: PluginPackages; report?: ChatFailureReporter; diagnostics?: DatabaseDiagnostics;
}): ChatDatabasePorts & { file: string } {
  const { db, file } = openDesktopDatabase({ userData, name: 'chats.db' }, { diagnostics });
  const upgrades = () => packages?.list().flatMap(({ bundled, contributions }) => bundled ? contributions?.surfaceUpgrades ?? [] : []) ?? [];
  return { ...openChatDatabase({ userData, db, client: sqliteClient({ db, file }), upgrades, liveChat: liveRecord('chat', 'ai_chats.id'),
    isBrowserTool, initializeTrash, sqliteTransaction, report }), file };
}
export type { ChatDatabasePorts };
