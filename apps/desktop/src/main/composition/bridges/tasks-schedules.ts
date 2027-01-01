import { bindScheduleRunCursor } from '@difm/tasks/adapters';
import { bindChatRetention, bindScheduledEngine as bindEngine, createDesktopSchedules as createSchedules } from '@difm/tasks/adapters';
import type { ChatFailureReporter } from '@difm/contracts';
import type { ObservabilityPort } from '@jini-ai/core/contracts/observability';
import type { DatabaseSync } from 'node:sqlite';
import type { ChatDatabasePorts } from '../../chat-database.ts';
import { createNodeGuardedHttpPorts } from '@jini-ai/platform/http/guarded';
import { bindPublicWeb } from '../../adapters/public-web.ts';
import { chatOwner, streamChatRun } from './chat-adapters.ts';
import type { ExternalMcp } from './extensions-adapters.ts';
import type { DesktopChat } from '../../desktop-chat-main.ts';
import { backgroundToolProfile } from '../../desktop-agent-turn-policy.ts';
import { bindScheduleDelivery } from './tasks-notifications.ts';
import { liveRecord, type TrashService, registerTrashTable } from './admin-storage.ts';

type Ports = Omit<Parameters<typeof createSchedules>[0], 'trash' | 'chats' | 'createDelivery' | 'readWeb'> & {
  chats: ChatDatabasePorts; trash: TrashService; protectedChats: () => string[];
  observability?: ObservabilityPort;
  notifications: Parameters<typeof bindScheduleDelivery>[0]['notifications'];
};

/** The app binds the protected chat history, notification outbox, public web and Trash policies. */
export function createDesktopSchedules({ chats, trash, notifications, protectedChats, observability, ...ports }: Ports): ReturnType<typeof createSchedules> {
  const { db } = ports;
  const cursor = bindScheduleRunCursor(db);
  const notifyApproval = (runId: string) => {
    notifications.service.enqueue({ channels: ['desktop'], event: {
      id: 'schedule-approval:' + runId, at: Date.now(), name: 'approval-expiring', severity: 'high',
      title: 'A scheduled run needs approval', body: 'Review the request in Scheduled Jobs.',
      target: { kind: 'schedule-run', cursor: cursor(runId) },
    } });
    notifications.wake();
  };
  return createSchedules({ ...ports, notifyApproval, observability, readWeb: bindPublicWeb({ ...createNodeGuardedHttpPorts({}), observability }), createDelivery: () => bindScheduleDelivery({ db, notifications }),
    chats: {
      pinning: { list: chats.pinning.list, setPinned: async (input) => Boolean(await chats.pinning.setPinned(input)) },
      retention: (runId) => bindDesktopChatRetention({ db: chats.db, protectedChats, trash, runId }),
    },
    trash: {
      live: liveRecord('schedule', 'scheduler_schedules.id'),
      register: (options) => registerTrashTable(trash, 'schedule', db, 'scheduler_schedules', options),
      importDeleted: (ids) => { trash.move('schedule', ids, { actor: 'system', turn: 'Legacy Trash migration' }); },
      move: (id, caller) => { trash.move('schedule', [id], caller); },
    },
  });
}

export function bindDesktopChatRetention({ db, protectedChats, trash, runId }: {
  db: DatabaseSync; protectedChats: () => string[]; trash: Pick<TrashService, 'move'>; runId: string;
}) {
  return bindChatRetention({
    db, protectedChats, owner: chatOwner, liveChat: liveRecord('chat', 'c.id'),
    moveToTrash: (id) => { trash.move('chat', [id], { actor: 'system', turn: runId }); },
  });
}

export function bindScheduledEngine({ chat, report, tokenLimit }: { tokenLimit: (id: string) => void; chat: () => Promise<DesktopChat>; report?: ChatFailureReporter }) {
  return bindEngine({ chat, tokenLimit, toolProfile: backgroundToolProfile, streamChatRun, report });
}

export function bindRecipeToolAvailability(mcp: Pick<ExternalMcp, 'list' | 'catalog'>) {
  return (plugin: string, name: string) => mcp.list().some(({ id }) => {
    const connection = mcp.catalog({ id });
    return connection?.source.pluginId === plugin
      && connection.tools.some((tool) => tool.name === name);
  });
}
