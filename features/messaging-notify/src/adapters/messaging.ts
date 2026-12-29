import { randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { redactSecrets, type ChatFailureReporter, type MessagingRequest, type PhoneRunIngress, type PluginCatalogs, type PluginChannel } from '@difm/contracts';
import { createMessaging } from '../core/messaging/service.ts';
import type { ApprovalTarget, ApprovalsPort, ChannelAdapter, ChannelAttachment, ChannelVault, Decision } from '../core/messaging/ports.ts';
import type { IncomingText } from '../core/index.ts';
import { createSqliteMessagingStore, migrateMessaging } from './messaging/sqlite.ts';
import { bindMessagingVoice, type NoteAudio, type VoiceAudio } from './messaging-voice.ts';
import { createMessagingEvents } from './messaging-events.ts';
import { bindMessagingNotifications } from './messaging-notifications.ts';
import { bindWebhookListener, type WebhookListener } from './messaging-webhook.ts';
import { createMessageDrafts } from './messaging/drafts.ts';

type Messaging = ReturnType<typeof createMessaging>;
type Channel = { id: string; name: string; config: PluginChannel; i18n?: PluginCatalogs };
type Phone = Pick<PhoneRunIngress, 'receive'> & {
  reviews: {
    isPending: (target: ApprovalTarget) => boolean;
    decide: (input: ApprovalTarget & { decision: Decision; pairingId: string }) => boolean;
  };
};

type Ports<Audio extends NoteAudio> = {
  db: DatabaseSync;
  openListener: WebhookListener;
  listChannels: () => readonly Channel[];
  channelEnabled: (id: string) => boolean;
  openVault: (input: { id: string; binding: string }) => ChannelVault & { close: () => void; last4: () => string | null };
  openPlugin: (input: Pick<PluginChannel, 'server' | 'continuous' | 'attachments' | 'hostEnv'> & { id: string; enabled: () => boolean; useWebhook: boolean }) =>
    ChannelAdapter & { loadAudio: (input: { mediaId: string; credential: string; signal: AbortSignal }) => Promise<Audio> };
  taskApprovals: ApprovalsPort;
  phone: Phone;
  receive: (input: IncomingText) => Promise<void>;
  usePhoneTasks: () => boolean;
  audio: VoiceAudio<Audio>;
  changed: () => void;
  report?: ChatFailureReporter;
};

function bindPolling({ messaging, enabled, signal, report }: { messaging: Messaging; enabled: () => boolean; signal: AbortSignal; report?: ChatFailureReporter }) {
  let pending: Promise<void> | undefined;
  let problem: string | null = null;
  const wake = () => {
    if (signal.aborted || pending || !enabled()) return;
    pending = messaging.poll().then(() => { problem = null; }).catch((error: unknown) => {
      if (signal.aborted) return;
      report?.({ operation: 'messaging.poll', error });
      problem = redactSecrets({ input: error instanceof Error ? error.message : 'Check the channel connection and vault.' });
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

function openChannel<Audio extends NoteAudio>({ db, openVault, openPlugin, taskApprovals, channelEnabled, receive, phone, usePhoneTasks, audio, channel, signal, report, openListener }: Ports<Audio> & {
  channel: Channel; signal: AbortSignal;
}) {
  const { id, name, config } = channel;
  const { server, binding, legacyAccounts, webhook, continuous, attachments, phoneTasks, replyResults, allowPairedSenderAcrossChats, hostEnv, ...labels } = config;
  const vault = openVault({ id, binding });
  const enabled = () => channelEnabled(id);
  const now = Date.now;
  const events = createMessagingEvents({ db, channel: id });
  const adapter = openPlugin({ id, server, enabled, useWebhook: Boolean(webhook), continuous, attachments, hostEnv });
  const voice = bindMessagingVoice({ audio, loadAudio: adapter.loadAudio, enabled, report,
    receive: (input) => receive({ ...input, channel: name }) });
  const messaging: Messaging = createMessaging({
    channel: adapter, vault, report,
    store: createSqliteMessagingStore({ db, ...(legacyAccounts ? {} : { namespace: id }) }),
    approvals: {
      pending: (target) => phone.reviews.isPending(target) || taskApprovals.pending(target),
      decide: ({ decision, ...target }) => phone.reviews.decide({ ...target, decision, pairingId: messaging.pairing()?.id ?? '' })
        || taskApprovals.decide({ ...target, decision }),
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
    receive: messaging.webhook, signal, report, openListener }) : bindPolling({ messaging, enabled: connected, signal, report });
  return { view: { id, name, i18n: channel.i18n, ...labels }, enabled, receiver, messaging, events, voice, last4: vault.last4, close: vault.close,
    attaches: Boolean(attachments), revision: JSON.stringify(config),
    notifications: bindMessagingNotifications({ db, messaging, now, channel: id, legacyEvents: legacyAccounts, enabled }) };
}

type ChannelRuntime = ReturnType<typeof openChannel>;

function bindChannelSettings({ channels, signal, changed }: { channels: ChannelRuntime[]; signal: AbortSignal; changed: () => void }) {
  return {
    list: () => channels.filter((channel) => channel.enabled()).map(({ view }) => view),
    connections: () => channels.filter(({ enabled }) => enabled()).map(({ view, messaging, receiver }) => {
      const status = messaging.status();
      return { id: view.id, name: view.name, connected: Boolean(status.account), paired: status.paired, pollingProblem: receiver.problem() };
    }),
    /** What a card calls a channel: its name and the account it is signed in to. */
    label: (id: string) => {
      const channel = channels.find(({ view }) => view.id === id);
      if (!channel) return 'This channel';
      return [channel.view.name, channel.messaging.status().account?.label].filter(Boolean).join(' · ');
    },
    disconnectRevision: (id: string) => {
      const channel = channels.find(({ view }) => view.id === id);
      const status = channel?.messaging.status();
      return JSON.stringify([channel?.enabled(), status?.account, status?.paired]);
    },
    configure: async (request: MessagingRequest) => {
      signal.throwIfAborted();
      const channel = channels.find(({ view, enabled }) => view.id === request.id && (enabled() || request.action === 'disconnect'));
      if (!channel) throw new Error('Enable the channel plugin to manage its settings.');
      await applyMessagingAction({ messaging: channel.messaging, request });
      if (request.action === 'connect' || request.action === 'disconnect') changed();
      if (request.action === 'unpair' || request.action === 'disconnect') channel.voice.clear();
      return { ...channel.messaging.status(), pollingProblem: request.action === 'status' ? channel.receiver.problem() : null,
        voiceProblem: channel.voice.problem() };
    },
  };
}

function bindChannelSend(find: (id: string) => ChannelRuntime | undefined, report?: ChatFailureReporter) {
  return async ({ id, pairingId, text, signal }: { id: string; pairingId: string; text: string; signal: AbortSignal }) => {
    const channel = find(id);
    if (!channel) return { status: 'not_sent' };
    const result = await channel.messaging.sendWithReceipt({ pairingId, text, signal }, ({ messageId, confirmation }) => {
      try { channel.events.record({ pairingId, messageId, state: confirmation ?? 'sent', at: Date.now() }); }
      catch (error) { report?.({ operation: 'messaging.receipt.persist', error }); }
    });
    switch (result.kind) {
      case 'delivered': return { status: result.confirmation ?? 'sent', messageId: result.messageId };
      case 'uncertain': return { status: 'unknown' };
      case 'confirmed-no-effect': return { status: 'rate_limited' };
      case 'permanent-failure': return { status: 'not_sent' };
    }
  };
}

export function startDesktopMessaging<Audio extends NoteAudio>(ports: Ports<Audio>) {
  const { db } = ports;
  migrateMessaging({ db });
  const controller = new AbortController();
  const channels = ports.listChannels().map((channel) => openChannel({ ...ports, channel, signal: controller.signal }));
  const channelSettings = bindChannelSettings({ channels, signal: controller.signal, changed: ports.changed });
  const pending = new Set<Promise<unknown>>();
  const settings = { ...channelSettings, configure: async (input: MessagingRequest) => {
    const work = channelSettings.configure(input);
    pending.add(work);
    try { return await work; }
    finally { pending.delete(work); }
  } };
  const find = (id: string) => channels.find((channel) => channel.view.id === id && channel.enabled());
  return {
    settings,
    credential: ({ id }: { id: string }) => {
      const channel = channels.find(({ view }) => view.id === id);
      return { connected: Boolean(channel?.messaging.status().account), last4: channel?.last4() ?? null };
    },
    notifications: channels.map(({ notifications }) => notifications),
    channelName: (id: string) => channels.find(({ view }) => view.id === id)?.view.name,
    deliveryTargets: () => channels.flatMap(({ enabled, messaging, view }) => {
      const peer = enabled() && messaging.pairing();
      return peer ? [{ id: view.id, pairingId: peer.id, label: view.name }] : [];
    }),
    target: ({ id }: { id: string }) => {
      const channel = find(id);
      const peer = channel?.messaging.pairing();
      const account = channel?.messaging.status().account;
      if (channel && peer && account) return { name: channel.view.name, peer, account: account.label, attaches: channel.attaches, revision: channel.revision };
    },
    send: bindChannelSend(find, ports.report),
    drafts: createMessageDrafts({ db }),
    attach: async ({ id, ...input }: { id: string; pairingId: string; attachment: ChannelAttachment; signal: AbortSignal }) =>
      await find(id)?.messaging.attach(input) ?? { kind: 'permanent-failure' as const },
    receipt: ({ id, messageId }: { id: string; messageId: string }) => {
      const channel = find(id);
      const peer = channel?.messaging.pairing();
      return channel && peer && channel.events.lookup({ pairingId: peer.id, messageId, at: Date.now() }) || { state: 'unavailable' };
    },
    stop: () => { controller.abort(); for (const { receiver } of channels) receiver.stop(); },
    drain: async () => {
      await Promise.all([Promise.allSettled(pending), ...channels.flatMap(({ receiver, messaging }) => [receiver.drain(), messaging.drainSends()])]);
      await Promise.all(channels.map(({ voice }) => voice.drain()));
    },
    close: () => { for (const channel of channels) channel.close(); },
  };
}
