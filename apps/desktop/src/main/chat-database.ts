import { openChatDatabase, type ChatDatabasePorts } from './composition/bridges/chat-adapters.ts';
import { openDesktopDatabase } from './desktop-database.ts';
import { sqliteClient, sqliteTransaction } from './sqlite-client.ts';
import { initializeTrash, liveRecord } from './trash/service.ts';
import { isBrowserTool } from './tool-activity.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { ChatFailureReporter } from '@difm/contracts';

export function createChatDatabase({ userData, packages, report }: { userData: string; packages?: PluginPackages; report?: ChatFailureReporter }): ChatDatabasePorts {
  const { db, file } = openDesktopDatabase({ userData, name: 'chats.db' });
  const upgrades = () => packages?.list().flatMap(({ bundled, contributions }) => bundled ? contributions?.surfaceUpgrades ?? [] : []) ?? [];
  return openChatDatabase({ userData, db, client: sqliteClient({ db, file }), upgrades, liveChat: liveRecord('chat', 'ai_chats.id'),
    isBrowserTool, initializeTrash, sqliteTransaction, report });
}
export type { ChatDatabasePorts };
