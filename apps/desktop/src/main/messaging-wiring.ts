import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createMessaging } from '@difm/messaging';
import { createSqliteMessagingStore, migrateMessaging } from '@difm/messaging/sqlite';
import { messagingChannel, messagingRequest, type MessagingRequest } from '../contracts/messaging.ts';
import type { PluginChannel } from '../contracts/plugin-contributions.ts';
import { bindMessagingApprovals } from './messaging-approvals.ts';
import { bindPluginChannel } from './messaging-channel-mcp.ts';
import { createMessagingEvents } from './messaging-events.ts';
import { bindMessagingNotifications } from './messaging-notifications.ts';
import { bindMessagingVault } from './messaging-vault-adapter.ts';
import { bindWebhookListener } from './messaging-webhook.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';
import type { PluginPackages } from './plugins/packages.ts';
import { sqliteTransaction } from './sqlite-client.ts';
import type { bindIncomingChat } from './messaging-chat.ts';
import type { TaskService } from './tasks/service.ts';

type Messaging = ReturnType<typeof createMessaging>;
type IpcPorts = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = IpcPorts & { userData: string; db: DatabaseSync; tasks: TaskService; packages: PluginPackages; call: LocalPluginMcp;
  incoming: ReturnType<typeof bindIncomingChat> };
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

function openChannel({ db, userData, tasks, packages, call, incoming, channel, signal }: Omit<Ports, keyof IpcPorts> & {
  channel: Channel; signal: AbortSignal;
}) {
  const { id, name, config } = channel;
  const { server, binding, legacyAccounts, webhook, attachments, ...labels } = config;
  const vault = bindMessagingVault({ userData, id, binding });
  restoreLegacyChannel({ db, channel, hasAccount: Boolean(vault.account({})) });
  const enabled = () => packages.enabled({ id });
  const now = Date.now;
  const events = createMessagingEvents({ db, channel: id });
  const legacyApprovals = bindMessagingApprovals({ db, tasks, now });
  const messaging: Messaging = createMessaging({
    channel: bindPluginChannel({ call, id, server, enabled, useWebhook: Boolean(webhook), attachments }), vault,
    store: createSqliteMessagingStore({ db, ...(legacyAccounts ? {} : { namespace: id }) }),
    approvals: {
      pending: (target) => incoming.reviews.isPending(target) || legacyApprovals.pending(target),
      decide: ({ decision, ...target }) => incoming.reviews.decide({ ...target, decision, pairingId: messaging.pairing()?.id ?? '' })
        || legacyApprovals.decide({ ...target, decision }),
    }, now, newId: randomUUID,
    pairingCommand: (code) => config.pairingCommand.replace('{code}', code),
    newCode: () => randomBytes(16).toString('hex'), signal, enabled,
    logIgnored: ({ reason }) => console.info('[difm] Ignored messaging update', reason),
    events: { ...events, receive: ({ pairing, text, signal }) => incoming.receive({ text, route: {
      channel: name, pairing, signal,
      current: () => messaging.pairing()?.id === pairing.id,
      send: (input) => messaging.send({ ...input, pairingId: pairing.id }),
      attach: (attachment) => messaging.attach({ pairingId: pairing.id, attachment }),
    } }) },
  });
  const receiver = webhook ? bindWebhookListener({ id, config: webhook, active: () => enabled() && Boolean(vault.account({})),
    receive: messaging.webhook, signal }) : bindPolling({ messaging, enabled, signal });
  return { view: { id, name, ...labels }, enabled, receiver, messaging, events, close: vault.close,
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
    const channel = channels.find(({ view, enabled }) => view.id === request.id && enabled());
    if (!channel) throw new Error('Enable the channel plugin to manage its settings.');
    await applyMessagingAction({ messaging: channel.messaging, request });
    return { ...channel.messaging.status(), pollingProblem: request.action === 'status' ? channel.receiver.problem() : null };
  };
  ipcMain.handle(messagingChannel, async (event, input: unknown) => {
    assertSender({ event });
    const work = handle(input);
    pending.add(work);
    try { return await work; }
    finally { pending.delete(work); }
  });
  return () => Promise.allSettled(pending);
}

export function startDesktopMessaging(ports: Ports) {
  const { db, packages } = ports;
  migrateMessaging({ db });
  db.exec('CREATE TABLE IF NOT EXISTS messaging_channel_upgrades (id TEXT PRIMARY KEY) STRICT');
  const controller = new AbortController();
  const channels = packages.list().flatMap(({ id, name, bundled, contributions }) => bundled && contributions?.channel
    ? [openChannel({ ...ports, channel: { id, name, config: contributions.channel }, signal: controller.signal })] : []);
  const drainIpc = registerMessagingIpc({ ...ports, channels, signal: controller.signal });
  const find = (id: string) => channels.find((channel) => channel.view.id === id && channel.enabled());
  return {
    notifications: channels.map(({ notifications }) => notifications),
    target: ({ id }: { id: string }) => {
      const channel = find(id);
      const peer = channel?.messaging.pairing();
      const account = channel?.messaging.status().account;
      if (channel && peer && account) return { name: channel.view.name, peer, account: account.label };
    },
    send: async ({ id, pairingId, text, signal }: { id: string; pairingId: string; text: string; signal: AbortSignal }) => {
      const channel = find(id);
      if (!channel) return { status: 'not_sent' };
      const result = await channel.messaging.sendWithReceipt({ pairingId, text, signal }, ({ messageId, confirmation }) => {
        try { channel.events.record({ pairingId, messageId, state: confirmation ?? 'sent', at: Date.now() }); }
        catch { console.warn('[difm] Could not save the message receipt.'); }
      });
      switch (result.kind) {
        case 'delivered': return { status: result.confirmation ?? 'sent', messageId: result.messageId };
        case 'uncertain': return { status: 'unknown' };
        case 'confirmed-no-effect': return { status: 'rate_limited' };
        case 'permanent-failure': return { status: 'not_sent' };
      }
    },
    receipt: ({ id, messageId }: { id: string; messageId: string }) => {
      const channel = find(id);
      const peer = channel?.messaging.pairing();
      return channel && peer && channel.events.lookup({ pairingId: peer.id, messageId, at: Date.now() }) || { state: 'unavailable' };
    },
    stop: () => { controller.abort(); for (const { receiver } of channels) receiver.stop(); },
    drain: () => Promise.all([drainIpc(), ...channels.flatMap(({ receiver, messaging }) => [receiver.drain(), messaging.drainSends()])]),
    close: () => { for (const channel of channels) channel.close(); },
  };
}
