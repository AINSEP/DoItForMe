import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createMessaging } from '@difm/messaging';
import { createSqliteMessagingStore, migrateMessaging } from '@difm/messaging/sqlite';
import { messagingChannel, messagingRequest, type MessagingRequest } from '../contracts/messaging.ts';
import type { PluginChannel } from '../contracts/plugin-contributions.ts';
import { bindMessagingApprovals } from './messaging-approvals.ts';
import { bindPluginChannel } from './messaging-channel-mcp.ts';
import { bindMessagingNotifications } from './messaging-notifications.ts';
import { bindMessagingVault } from './messaging-vault-adapter.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';
import type { PluginPackages } from './plugins/packages.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import type { TaskService } from './tasks/service.ts';

type Messaging = ReturnType<typeof createMessaging>;
type IpcPorts = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = IpcPorts & { userData: string; db: DatabaseSync; tasks: TaskService; packages: PluginPackages; call: LocalPluginMcp };
type Channel = { id: string; name: string; config: PluginChannel };

function bindPolling({ messaging, enabled, signal }: { messaging: Messaging; enabled: () => boolean; signal: AbortSignal }) {
  let pending: Promise<void> | undefined;
  let problem: string | null = null;
  const wake = () => {
    if (signal.aborted || pending || !enabled()) return;
    pending = messaging.poll().then(() => { problem = null; }).catch((error: unknown) => {
      if (!signal.aborted) problem = error instanceof Error ? error.message : 'Check the channel connection and vault.';
    }).finally(() => { pending = undefined; });
  };
  const timer = setInterval(wake, 2_000);
  timer.unref();
  wake();
  return { problem: () => problem, stop: () => clearInterval(timer), drain: () => pending ?? Promise.resolve() };
}

async function applyMessagingAction({ messaging, request }: { messaging: Messaging; request: MessagingRequest }) {
  switch (request.action) {
    case 'connect': return messaging.connect({ credential: request.credential });
    case 'pair': return messaging.pair();
    case 'unpair': return messaging.unpair();
    case 'disconnect': return messaging.disconnect();
    case 'status': return;
  }
}

function restoreLegacyChannel({ db, channel, hasAccount }: { db: DatabaseSync; channel: Channel; hasAccount: boolean }) {
  if (!channel.config.legacyAccounts) return;
  sqliteTransaction({ db, work: () => {
    const restored = db.prepare('INSERT OR IGNORE INTO messaging_channel_upgrades (id) VALUES (?)').run(channel.id);
    if (Number(restored.changes) && hasAccount) db.prepare('UPDATE plugin_installs SET enabled = 1 WHERE id = ?').run(channel.id);
  } });
}

function openChannel({ db, userData, tasks, packages, call, channel, signal }: Omit<Ports, keyof IpcPorts> & {
  channel: Channel; signal: AbortSignal;
}) {
  const { id, name, config } = channel;
  const { server, binding, legacyAccounts, ...labels } = config;
  const vault = bindMessagingVault({ userData, id, binding });
  restoreLegacyChannel({ db, channel, hasAccount: Boolean(vault.account({})) });
  const enabled = () => packages.enabled({ id });
  const now = Date.now;
  const messaging = createMessaging({
    channel: bindPluginChannel({ call, id, server, enabled }), vault,
    store: createSqliteMessagingStore({ db, ...(legacyAccounts ? {} : { namespace: id }) }),
    approvals: bindMessagingApprovals({ db, tasks, now }), now, newId: randomUUID,
    pairingCommand: (code) => config.pairingCommand.replace('{code}', code),
    newCode: () => randomBytes(16).toString('hex'), signal,
    logIgnored: ({ reason }) => console.info('[difm] Ignored messaging update', reason),
  });
  const polling = bindPolling({ messaging, enabled, signal });
  return { view: { id, name, ...labels }, enabled, polling, messaging, last4: vault.last4, close: vault.close,
    notifications: bindMessagingNotifications({ db, messaging, now, channel: id, legacyEvents: legacyAccounts, enabled }) };
}

function registerMessagingIpc({ ipcMain, assertSender, channels, signal }: IpcPorts & {
  channels: ReturnType<typeof openChannel>[]; signal: AbortSignal;
}) {
  const pending = new Set<Promise<unknown>>();
  const handle = async (input: unknown) => {
    signal.throwIfAborted();
    const request = messagingRequest.parse(input);
    if (request.action === 'list') return channels.filter((channel) => channel.enabled()).map(({ view }) => view);
    const channel = channels.find(({ view, enabled }) => view.id === request.id && (enabled() || request.action === 'disconnect'));
    if (!channel) throw new Error('Enable the channel plugin to manage its settings.');
    await applyMessagingAction({ messaging: channel.messaging, request });
    return { ...channel.messaging.status(), pollingProblem: request.action === 'status' ? channel.polling.problem() : null };
  };
  const request = async (input: unknown) => {
    const work = handle(input);
    pending.add(work);
    try { return await work; }
    finally { pending.delete(work); }
  };
  ipcMain.handle(messagingChannel, (event, input: unknown) => {
    assertSender({ event });
    return request(input);
  });
  return { request, drain: () => Promise.allSettled(pending) };
}

export function startDesktopMessaging(ports: Ports) {
  const { db, packages } = ports;
  migrateMessaging({ db });
  db.exec('CREATE TABLE IF NOT EXISTS messaging_channel_upgrades (id TEXT PRIMARY KEY) STRICT');
  const controller = new AbortController();
  const channels = packages.list().flatMap(({ id, name, bundled, contributions }) => bundled && contributions?.channel
    ? [openChannel({ ...ports, channel: { id, name, config: contributions.channel }, signal: controller.signal })] : []);
  const ipc = registerMessagingIpc({ ...ports, channels, signal: controller.signal });
  return {
    request: ipc.request,
    credential: ({ id }: { id: string }) => {
      const channel = channels.find(({ view }) => view.id === id);
      return { connected: Boolean(channel?.messaging.status().account), last4: channel?.last4() ?? null };
    },
    notifications: channels.map(({ notifications }) => notifications),
    stop: () => { controller.abort(); for (const { polling } of channels) polling.stop(); },
    drain: () => Promise.all([ipc.drain(), ...channels.map(({ polling }) => polling.drain())]),
    close: () => { for (const channel of channels) channel.close(); },
  };
}
