import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createMessaging } from '@difm/messaging';
import { createSqliteMessagingStore, migrateMessaging } from '@difm/messaging/sqlite';
import { createTelegramAdapter, TelegramError } from '@difm/messaging/telegram';
import { messagingChannel, messagingRequest, type MessagingRequest } from '../contracts/messaging.ts';
import { bindMessagingApprovals } from './messaging-approvals.ts';
import { bindMessagingNotifications } from './messaging-notifications.ts';
import { bindMessagingVault } from './messaging-vault-adapter.ts';
import type { TaskService } from './tasks/service.ts';

type Messaging = ReturnType<typeof createMessaging>;
type IpcPorts = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = IpcPorts & { userData: string; db: DatabaseSync; tasks: TaskService };

function bindPolling({ messaging, controller }: { messaging: Messaging; controller: AbortController }) {
  let pending: Promise<void> | undefined;
  let problem: string | null = null;
  const wake = () => {
    if (controller.signal.aborted || pending) return;
    pending = messaging.poll().then(() => { problem = null; }).catch((error: unknown) => {
      if (!controller.signal.aborted) problem = error instanceof TelegramError ? error.message : 'Check the bot connection and vault.';
    }).finally(() => { pending = undefined; });
  };
  const timer = setInterval(wake, 2_000);
  timer.unref();
  wake();
  return {
    problem: () => problem,
    stop: () => { controller.abort(); clearInterval(timer); },
    drain: () => pending ?? Promise.resolve(),
  };
}

async function applyMessagingAction({ messaging, request }: { messaging: Messaging; request: MessagingRequest }) {
  switch (request.action) {
    case 'connect': return messaging.connect({ credential: request.token });
    case 'pair': return messaging.pair();
    case 'unpair': return messaging.unpair();
    case 'disconnect': return messaging.disconnect();
    case 'status': return;
  }
}

function bindMessagingActions({ messaging, controller, problem }: {
  messaging: Messaging; controller: AbortController; problem: () => string | null;
}) {
  return async ({ input }: { input: unknown }) => {
    if (controller.signal.aborted) throw new Error('The app is closing.');
    const result = messagingRequest.safeParse(input);
    if (!result.success) throw new Error('Enter a bot token or choose a messaging action.');
    const request = result.data;
    try {
      await applyMessagingAction({ messaging, request });
      return { ...messaging.status(), pollingProblem: request.action === 'status' ? problem() : null };
    } catch (error) {
      throw new Error(error instanceof TelegramError ? error.message : 'Messaging settings could not be updated. Check the bot and vault.');
    }
  };
}

function registerMessagingIpc({ ipcMain, assertSender, handle }: IpcPorts & { handle: ReturnType<typeof bindMessagingActions> }) {
  const pending = new Set<Promise<unknown>>();
  ipcMain.handle(messagingChannel, async (event, input: unknown) => {
    assertSender({ event });
    const work = handle({ input });
    pending.add(work);
    try { return await work; }
    finally { pending.delete(work); }
  });
  return () => Promise.allSettled(pending);
}

export function startDesktopMessaging({ db, userData, tasks, ipcMain, assertSender }: Ports) {
  migrateMessaging({ db });
  const controller = new AbortController();
  const vault = bindMessagingVault({ userData });
  const now = Date.now;
  const messaging = createMessaging({
    channel: createTelegramAdapter({ fetch, timeout: ({ ms }) => AbortSignal.timeout(ms) }),
    vault, store: createSqliteMessagingStore({ db }), approvals: bindMessagingApprovals({ db, tasks, now }),
    now, newId: randomUUID, newCode: () => randomBytes(16).toString('hex'), signal: controller.signal,
    logIgnored: ({ reason }) => console.info('[difm] Ignored messaging update', reason),
  });
  const polling = bindPolling({ messaging, controller });
  const drainIpc = registerMessagingIpc({ ipcMain, assertSender,
    handle: bindMessagingActions({ messaging, controller, problem: polling.problem }) });
  return {
    notifications: bindMessagingNotifications({ db, messaging, now }),
    stop: polling.stop,
    drain: () => Promise.all([polling.drain(), drainIpc()]),
    close: vault.close,
  };
}
