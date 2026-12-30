import { CHAT_CHANNELS } from '../../../contracts/bridge.ts';
import { type TrashService, registerTrashTable } from './admin-storage.ts';
import { bindLibraryTrash } from '@difm/library-media/adapters';
import { bindWorkspaceTrash } from './admin-trash-workspace.ts';
import { bindChatTrash } from './admin-trash-chat.ts';
import { TASK_CHANNELS } from '../../../contracts/tasks.ts';
import { NOTES_CHANNELS } from '../../../contracts/notes.ts';
import { createPluginPackages } from './extensions-adapters.ts';
import { viewChannels } from '../../../contracts/views.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createChatDatabase } from '../../chat-database.ts';
import { createChatRunStore } from './chat-adapters.ts';
import { bindDesktopMcp } from '../../desktop-mcp-wiring.ts';
import { startDesktopLibrary } from './library-resources.ts';
import { scheduleChangedChannel } from '../../../contracts/schedules.ts';
import type { ServicePorts } from '../ports.ts';
import { libraryDocumentChanged } from './library-documents.ts';

export type PluginPackagesForCleanup = Pick<ReturnType<typeof createPluginPackages>, 'cleanup'>;

export function wireTrashCollections({ db, trash, library, chats, runs, publishChange, packages, mcp, report }: {
  db: ReturnType<typeof openDesktopDatabase>['db']; trash: TrashService; library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  chats: ReturnType<typeof createChatDatabase>; runs: ReturnType<typeof createChatRunStore>; publishChange: ServicePorts['publishChange'];
  packages: PluginPackagesForCleanup; mcp: ReturnType<typeof bindDesktopMcp>; report?: import('@difm/admin').AdminFailure;
}) {
  bindWorkspaceTrash({ db, trash, refresh: {
    notes: () => publishChange({ channel: NOTES_CHANNELS.changed }),
    tasks: () => publishChange({ channel: TASK_CHANNELS.changed }),
    views: () => publishChange({ channel: viewChannels.changed }),
  } });
  bindChatTrash({ db: chats.db, trash, protectedChats: runs.protectedChats,
    changed: () => { publishChange({ channel: CHAT_CHANNELS.historyChanged }); publishChange({ channel: scheduleChangedChannel }); } });
  const cleanupLibrary = bindLibraryTrash({ db, library: library.library, changed: libraryDocumentChanged({ publishChange }),
    register: (options) => registerTrashTable(trash, 'library', db, 'library_items', options),
  });
  let pending = Promise.resolve();
  return () => {
    pending = pending.then(async () => {
      const results = await Promise.allSettled([cleanupLibrary(), packages.cleanup((input) => mcp.reconcilePlugin({ ...input, servers: [] }))]);
      for (const result of results) if (result.status === 'rejected') report?.({ operation: 'admin.trash.cleanup', error: result.reason });
    });
    return pending;
  };
}
