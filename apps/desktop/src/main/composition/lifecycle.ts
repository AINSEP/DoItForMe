import type { WebContents } from 'electron';
import { redactError } from '../../contracts/redaction.ts';
import { wireAudio } from '../audio.ts';
import { startDesktopMessaging, createDesktopNotifications } from './bridges/messaging-resources.ts';
import { bindIncomingChat } from './bridges/messaging-chat.ts';
import type { wirePhoneRuns } from './bridges/phone-chat.ts';
import { createPluginPackages } from './bridges/extensions-adapters.ts';
import { openDesktopDatabase } from '../desktop-database.ts';
import { createChatDatabase } from '../chat-database.ts';
import { createChatRunStore } from './bridges/chat-adapters.ts';
import { bindDesktopMcp } from '../desktop-mcp-wiring.ts';
import { type DesktopChat } from '../desktop-chat-main.ts';
import { startDesktopInventory } from '../desktop-inventory-cache.ts';
import { registerDesktopLibrary } from './slices/library-media.ts';
import { createDesktopSchedules } from '../scheduler-wiring.ts';
import { type BrowserCompanion } from '../browser-tab/wiring.ts';
import type { ServicePorts } from './ports.ts';

export function bindServiceShutdown({ ready, db, chats, inventory, mcp, runs, packages, libraryIpc, drainTasks, schedules, notifications, messaging, incoming, phone, learning, browser, audio, stopTracker, stopGoals, logger, closeBackups }: {
  ready: Promise<DesktopChat>; db: ReturnType<typeof openDesktopDatabase>['db']; chats: ReturnType<typeof createChatDatabase>;
  inventory: ReturnType<typeof startDesktopInventory>; mcp: ReturnType<typeof bindDesktopMcp>; runs: ReturnType<typeof createChatRunStore>;
  packages: ReturnType<typeof createPluginPackages>; libraryIpc: ReturnType<typeof registerDesktopLibrary>;
  drainTasks: () => Promise<void>; schedules: ReturnType<typeof createDesktopSchedules>;
  notifications: ReturnType<typeof createDesktopNotifications>; messaging: ReturnType<typeof startDesktopMessaging>; stopTracker: () => void; stopGoals: () => void; logger: ServicePorts['logger'];
  incoming: ReturnType<typeof bindIncomingChat>; phone: ReturnType<typeof wirePhoneRuns>['phone']; browser: BrowserCompanion; learning: { drain: () => Promise<unknown> };
  audio: ReturnType<typeof wireAudio>; closeBackups: () => Promise<void>;
}) {
  return async () => {
    // The expiry interval reads workspace storage even when no task is active.
    stopGoals();
    await closeBackups();
    stopTracker();
    messaging.stop();
    incoming.stop();
    phone.stop();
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

type WindowClose = (contents: WebContents) => Promise<unknown> | undefined;

export function bindServiceLifecycle(teardown: () => Promise<void>, closeAudio: (contents: WebContents) => void,
  stopChat: () => Promise<unknown> | undefined, recording?: { closeWindow: WindowClose }) {
  let closing: Promise<void> | undefined;
  const closeWindow: WindowClose = (contents) => {
    // Explicit quit owns both drains and may already have closed the workspace database.
    if (closing) return;
    closeAudio(contents);
    const chat = stopChat();
    const capture = recording?.closeWindow(contents);
    return chat ? Promise.all([chat, capture]) : capture;
  };
  return { close: () => closing ??= Promise.resolve().then(teardown), closeWindow };
}
