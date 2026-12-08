import { bindChatRetention, bindScheduledEngine as bindEngine, createDesktopSchedules as createSchedules } from '@difm/tasks/adapters';
import type { ChatFailureReporter } from '@difm/contracts';
import type { DatabaseSync } from 'node:sqlite';
import type { ChatDatabasePorts } from '../../chat-database.ts';
import { bindPublicWeb } from '../../adapters/public-web.ts';
import { chatOwner } from '../../chat-migration.ts';
import type { DesktopChat } from '../../desktop-chat-main.ts';
import { backgroundToolProfile } from '../../desktop-agent-turn-policy.ts';
import { streamChatRun } from '../../chat-run-stream.ts';
import { bindScheduleDelivery } from './tasks-notifications.ts';
import { liveRecord, type TrashService } from '../../trash/service.ts';
import { registerTrashTable } from '../../trash/sql.ts';

type Ports = Omit<Parameters<typeof createSchedules>[0], 'trash' | 'chats' | 'createDelivery' | 'readWeb'> & {
  chats: ChatDatabasePorts; trash: TrashService; protectedChat: () => string | undefined;
  notifications: Parameters<typeof bindScheduleDelivery>[0]['notifications'];
};

/** The app binds the protected chat history, notification outbox, public web and Trash policies. */
export function createDesktopSchedules({ chats, trash, notifications, protectedChat, ...ports }: Ports): ReturnType<typeof createSchedules> {
  const { db } = ports;
  return createSchedules({ ...ports, readWeb: bindPublicWeb({}), createDelivery: () => bindScheduleDelivery({ db, notifications }),
    chats: {
      pinning: { list: chats.pinning.list, setPinned: async (input) => Boolean(await chats.pinning.setPinned(input)) },
      retention: (runId) => bindDesktopChatRetention({ db: chats.db, protectedChat, trash, runId }),
    },
    trash: {
      live: liveRecord('schedule', 'scheduler_schedules.id'),
      register: (options) => registerTrashTable(trash, 'schedule', db, 'scheduler_schedules', options),
      importDeleted: (ids) => { trash.move('schedule', ids, { actor: 'system', turn: 'Legacy Trash migration' }); },
      move: (id, caller) => { trash.move('schedule', [id], caller); },
    },
  });
}

export function bindDesktopChatRetention({ db, protectedChat, trash, runId }: {
  db: DatabaseSync; protectedChat: () => string | undefined; trash: Pick<TrashService, 'move'>; runId: string;
}) {
  return bindChatRetention({
    db, protectedChat, owner: chatOwner, liveChat: liveRecord('chat', 'c.id'),
    moveToTrash: (id) => { trash.move('chat', [id], { actor: 'system', turn: runId }); },
  });
}

export function bindScheduledEngine({ chat, report }: { chat: () => Promise<DesktopChat>; report?: ChatFailureReporter }) {
  return bindEngine({ chat, toolProfile: backgroundToolProfile, streamChatRun, report });
}
