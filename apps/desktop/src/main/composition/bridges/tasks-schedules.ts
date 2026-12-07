import { createDesktopSchedules as createSchedules } from '@difm/tasks/adapters';
import type { ChatDatabasePorts } from '../../chat-database.ts';
import { bindPublicWeb } from '../../adapters/public-web.ts';
import { bindChatRetention } from '../../scheduler/chat-retention.ts';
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
    chats: { pinning: { list: chats.pinning.list, setPinned: async (input) => Boolean(await chats.pinning.setPinned(input)) }, retention: (runId) => bindChatRetention({ db: chats.db, trash, protectedChat, runId }) },
    trash: {
      live: liveRecord('schedule', 'scheduler_schedules.id'),
      register: (options) => registerTrashTable(trash, 'schedule', db, 'scheduler_schedules', options),
      importDeleted: (ids) => { trash.move('schedule', ids, { actor: 'system', turn: 'Legacy Trash migration' }); },
      move: (id, caller) => { trash.move('schedule', [id], caller); },
    },
  });
}
