import { bindSkillLearning } from '../plugins/skill-learning.ts';
import { redactError } from '../../contracts/redaction.ts';
import { wireAudio } from '../audio.ts';
import { startDesktopMessaging } from '../messaging-wiring.ts';
import { bindIncomingChat } from '../messaging-chat.ts';
import { bindPhoneChat } from '../phone-chat.ts';
import { createDesktopNotifications } from '../notifications-wiring.ts';
import { createPluginPackages } from '../plugins/packages.ts';
import { openDesktopDatabase } from '../desktop-database.ts';
import { createChatDatabase } from '../chat-database.ts';
import { createChatRunStore } from '../chat-runs.ts';
import { bindDesktopMcp } from '../desktop-mcp-wiring.ts';
import { type DesktopChat } from '../desktop-chat-main.ts';
import { startDesktopInventory } from '../desktop-inventory-cache.ts';
import { registerDesktopLibrary } from './slices/library-media.ts';
import { createDesktopSchedules } from '../scheduler-wiring.ts';
import { type BrowserCompanion } from '../browser-tab/wiring.ts';
import type { ServicePorts } from './ports.ts';

export function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, phone, learning, browser, audio, stopTracker, logger, closeBackups }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; stopTracker: () => void; logger: ServicePorts['logger'];
  incoming: ReturnType<typeof bindIncomingChat>; phone: ReturnType<typeof bindPhoneChat>; browser: BrowserCompanion; learning: ReturnType<typeof bindSkillLearning>;
  audio: ReturnType<typeof wireAudio>; closeBackups: () => Promise<void>;
}) {
  return async () => {
    await closeBackups();
    stopTracker();
    messaging.stop();
    incoming.stop();
    phone.stop();
    audio.stop();
    const browserClosed = browser?.close();
    const schedulesClosed = schedules.close();
    const notificationsClosed = notifications.close();
    await ready.then((chat) => chat.close()).catch((error: unknown) => logger.error('[difm] Chat shutdown failed', redactError(error)));
    await Promise.all([inventory.drain(), mcp.close(), runs.drain(), packages.ready, phone.drain().then(libraryIpc.close), drainTasks(), schedulesClosed, notificationsClosed, browserClosed, messaging.drain(), incoming.drain(), learning.drain(), audio.drain()]);
    messaging.close();
    db.close();
    chats.db.close();
  };
}
