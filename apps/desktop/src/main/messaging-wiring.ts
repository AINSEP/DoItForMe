import { redactSecrets } from '../contracts/redaction.ts';
import { emptyInput, jsonOutput, command } from './commands/actions.ts';
import { userCall, type DesktopRegistry } from './commands/service.ts';
import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { createMessaging } from '@difm/messaging';
import { createSqliteMessagingStore, migrateMessaging } from '@difm/messaging/sqlite';
import { messagingChannel, messagingRequest, type MessagingRequest } from '../contracts/messaging.ts';
import type { bindPhoneChat } from './phone-chat.ts';
import type { wireAudio } from './audio.ts';
import { bindMessagingVoice, type IncomingText } from './messaging-voice.ts';
import type { PluginCatalogs } from '../contracts/plugin-i18n.ts';
import type { PluginChannel } from '../contracts/plugin-contributions.ts';
import { bindMessagingApprovals } from './messaging-approvals.ts';
import { bindPluginChannel } from './messaging-channel-mcp.ts';
import { createMessagingEvents } from './messaging-events.ts';
import { bindMessagingNotifications } from './messaging-notifications.ts';
import { bindMessagingVault } from './composition/bridges/vault-messaging.ts';
import { bindWebhookListener } from './messaging-webhook.ts';
import type { LocalPluginMcp } from './plugins/local-mcp.ts';
import type { PluginPackages } from './plugins/packages.ts';
import type { TaskService } from './tasks/service.ts';

type Messaging = ReturnType<typeof createMessaging>;
type IpcPorts = { ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void };
type Ports = IpcPorts & { registry: DesktopRegistry; userData: string; db: DatabaseSync; tasks: TaskService; packages: PluginPackages; call: LocalPluginMcp;
  receive: (input: IncomingText) => Promise<void>; phone: ReturnType<typeof bindPhoneChat>; usePhoneTasks: () => boolean;
  audio: ReturnType<typeof wireAudio>; changed: () => void };
type Channel = { id: string; name: string; config: PluginChannel; i18n?: PluginCatalogs };

function bindPolling({ messaging, enabled, signal }: { messaging: Messaging; enabled: () => boolean; signal: AbortSignal }) {
  let pending: Promise<void> | undefined;
  let problem: string | null = null;
  const wake = () => {
    if (signal.aborted || pending || !enabled()) return;
    pending = messaging.poll().then(() => { problem = null; }).catch((error: unknown) => {
      if (!signal.aborted) problem = redactSecrets({ input: error instanceof Error ? error.message : 'Check the channel connection and vault.' });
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

function openChannel({ db, userData, tasks, packages, call, receive, phone, usePhoneTasks, audio, channel, signal }: Omit<Ports, keyof IpcPorts> & {
  channel: Channel; signal: AbortSignal;
}) {
  const { id, name, config } = channel;
  const { server, binding, legacyAccounts, webhook, continuous, attachments, phoneTasks, replyResults, allowPairedSenderAcrossChats, ...labels } = config;
  const vault = bindMessagingVault({ userData, id, binding });
  const enabled = () => packages.enabled({ id });
  const now = Date.now;
  const events = createMessagingEvents({ db, channel: id });
  const legacyApprovals = bindMessagingApprovals({ db, tasks, now });
  const adapter = bindPluginChannel({ call, id, server, enabled, useWebhook: Boolean(webhook), continuous, attachments });
  const voice = bindMessagingVoice({ audio, loadAudio: adapter.loadAudio, enabled,
    receive: (input) => receive({ ...input, channel: name }) });
  const messaging: Messaging = createMessaging({
    channel: adapter, vault,
    store: createSqliteMessagingStore({ db, ...(legacyAccounts ? {} : { namespace: id }) }),
    approvals: {
      pending: (target) => phone.reviews.isPending(target) || legacyApprovals.pending(target),
      decide: ({ decision, ...target }) => phone.reviews.decide({ ...target, decision, pairingId: messaging.pairing()?.id ?? '' })
        || legacyApprovals.decide({ ...target, decision }),
    }, now, newId: randomUUID,
    pairingCommand: (code) => config.pairingCommand.replace('{code}', code),
    newCode: () => randomBytes(16).toString('hex'), signal, enabled, replyResults, allowPairedSenderAcrossChats,
    logIgnored: ({ reason }) => console.info('[difm] Ignored messaging update', reason),
    events: { ...events, voice: voice.enqueue, receive: ({ pairing, text, signal, reply }) => {
      if (phoneTasks && (usePhoneTasks() || text.trim().startsWith('/'))) {
        return phone.receive({ text, route: {
          channel: name, pairing, signal,
          current: () => messaging.pairing()?.id === pairing.id,
          send: (input) => messaging.send({ ...input, pairingId: pairing.id }),
          attach: (attachment) => messaging.attach({ pairingId: pairing.id, attachment }),
        } });
      }
      return receive({ channel: name, text, signal, reply });
    } },
  });
  const connected = () => enabled() && Boolean(vault.account({}));
  const receiver = webhook ? bindWebhookListener({ id, config: webhook, active: connected,
    receive: messaging.webhook, signal }) : bindPolling({ messaging, enabled: connected, signal });
  return { view: { id, name, i18n: channel.i18n, ...labels }, enabled, receiver, messaging, events, voice, last4: vault.last4, close: vault.close,
    notifications: bindMessagingNotifications({ db, messaging, now, channel: id, legacyEvents: legacyAccounts, enabled }) };
}

function registerMessagingIpc({ ipcMain, assertSender, channels, signal, registry, changed }: IpcPorts & {
  channels: ReturnType<typeof openChannel>[]; signal: AbortSignal; registry: DesktopRegistry; changed: () => void;
}) {
  const pending = new Set<Promise<unknown>>();
  const handle = async (input: unknown) => {
    signal.throwIfAborted();
    const request = messagingRequest.parse(input);
    if (request.action === 'list') return channels.filter((channel) => channel.enabled()).map(({ view }) => view);
    const channel = channels.find(({ view, enabled }) => view.id === request.id && (enabled() || request.action === 'disconnect'));
    if (!channel) throw new Error('Enable the channel plugin to manage its settings.');
    await applyMessagingAction({ messaging: channel.messaging, request });
    if (request.action === 'connect' || request.action === 'disconnect') changed();
    if (request.action === 'unpair' || request.action === 'disconnect') channel.voice.clear();
    return { ...channel.messaging.status(), pollingProblem: request.action === 'status' ? channel.receiver.problem() : null,
      voiceProblem: channel.voice.problem() };
  };
  registry.register(command({ output: jsonOutput, id: 'messaging.connections', input: emptyInput,
    description: 'Check whether messaging channels are connected and how many phone recipients are paired. This checks settings, not recent run history.',
    risk: 'read', apply: () => channels.filter(({ enabled }) => enabled()).map(({ view, messaging, receiver }) => {
      const status = messaging.status();
      return { id: view.id, name: view.name, connected: Boolean(status.account), paired: status.paired, pollingProblem: receiver.problem() };
    }) }));
  for (const input of messagingRequest.options) {
    const action = input.shape.action.value;
    registry.register(command({ output: jsonOutput, id: 'messaging.' + action, input, uiOnly: true, description: 'Manage the local messaging channel.',
      risk: action === 'list' || action === 'status' ? 'read' : action === 'connect' ? 'secret' : 'local-reversible',
      apply: handle }));
  }
  const request = async (input: unknown) => {
    const command = messagingRequest.parse(input);
    const work = registry.invoke('messaging.' + command.action, command, userCall());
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

function bindChannelSend(find: (id: string) => ReturnType<typeof openChannel> | undefined) {
  return async ({ id, pairingId, text, signal }: { id: string; pairingId: string; text: string; signal: AbortSignal }) => {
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
  };
}

export function startDesktopMessaging(ports: Ports) {
  const { db, packages } = ports;
  migrateMessaging({ db });
  const controller = new AbortController();
  const channels = packages.list().flatMap(({ id, name, bundled, contributions, i18n }) => bundled && contributions?.channel
    ? [openChannel({ ...ports, channel: { id, name, config: contributions.channel, i18n }, signal: controller.signal })] : []);
  const ipc = registerMessagingIpc({ ...ports, channels, signal: controller.signal });
  const find = (id: string) => channels.find((channel) => channel.view.id === id && channel.enabled());
  return {
    request: ipc.request,
    credential: ({ id }: { id: string }) => {
      const channel = channels.find(({ view }) => view.id === id);
      return { connected: Boolean(channel?.messaging.status().account), last4: channel?.last4() ?? null };
    },
    notifications: channels.map(({ notifications }) => notifications),
    deliveryTargets: () => channels.flatMap(({ enabled, messaging, view }) => {
      const peer = enabled() && messaging.pairing();
      return peer ? [{ id: view.id, pairingId: peer.id, label: view.name }] : [];
    }),
    target: ({ id }: { id: string }) => {
      const channel = find(id);
      const peer = channel?.messaging.pairing();
      const account = channel?.messaging.status().account;
      if (channel && peer && account) return { name: channel.view.name, peer, account: account.label };
    },
    send: bindChannelSend(find),
    receipt: ({ id, messageId }: { id: string; messageId: string }) => {
      const channel = find(id);
      const peer = channel?.messaging.pairing();
      return channel && peer && channel.events.lookup({ pairingId: peer.id, messageId, at: Date.now() }) || { state: 'unavailable' };
    },
    stop: () => { controller.abort(); for (const { receiver } of channels) receiver.stop(); },
    drain: async () => {
      await Promise.all([ipc.drain(), ...channels.flatMap(({ receiver, messaging }) => [receiver.drain(), messaging.drainSends()])]);
      await Promise.all(channels.map(({ voice }) => voice.drain()));
    },
    close: () => { for (const channel of channels) channel.close(); },
  };
}
