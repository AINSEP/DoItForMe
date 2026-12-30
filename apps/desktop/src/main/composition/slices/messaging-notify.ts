import { bindLoopbackWebhook } from '../transport/loopback-webhook.ts';
import { wirePhoneRuns } from '../bridges/phone-chat.ts';
import { phoneArtifactCommand } from '@difm/chat/tools';
import { vaultStatusUse } from '../bridges/vault-ports.ts';
import { bindMessageDraftTools, bindMessageTools, bindMessagingSettingsCommands, bindNotificationCommands } from '@difm/messaging-notify/tools';
import { createDesktopNotifications, startDesktopMessaging } from '@difm/messaging-notify/adapters';
import { messagingChannel, messagingRequest, notificationChannel, notificationRequest, notificationsChangedChannel } from '@difm/contracts';
import { bindPluginChannel } from '../bridges/plugin-messaging.ts';
import { bindMessagingApprovals } from '../bridges/tasks-messaging.ts';
import { bindMessagingVault } from '../bridges/vault-messaging.ts';
import { startNotificationOutbox } from '../bridges/notification-outbox.ts';
import { notificationSink } from '../bridges/notification-native.ts';
import { bindIncomingChat } from '../bridges/messaging-chat.ts';
import { bindMessageFiles } from '../bridges/messaging-files.ts';
import type { DesktopLibrary } from '../bridges/library-resources.ts';
import { bindDesktopConfirmation } from '../../external-mcp-confirmation.ts';
import { sqliteTransaction } from '../../sqlite-client.ts';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';
import { fastApiId } from '../../../contracts/fast-api.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { audioChannels } from '../../../contracts/audio.ts';
import { wireAudio } from '../../audio.ts';
import { PLUGIN_CHANNELS } from '../../../contracts/plugins.ts';
import { nativeText } from '../../localized-dialog.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { assistantNotifications } from '../bridges/assistant-tasks.ts';
import { scheduleChangedChannel } from '../../../contracts/schedules.ts';
import type { ServicePorts } from '../ports.ts';
import type { openChatHistory } from './chat.ts';
import type { createDesktopIntegrations } from '../integrations.ts';

export function wireDesktopNotifications({ db, messaging, assertSender, registry, t, tasks, ...ports }: ServicePorts & {
  tasks: Parameters<typeof assistantNotifications>[0];
  registry: DesktopRegistry; db: ReturnType<typeof openDesktopDatabase>['db']; messaging: ReturnType<typeof startDesktopMessaging>;
  t?: ReturnType<typeof nativeText>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { ipcMain, publishChange, focus, notification } = ports;
  const report = ports.diagnostics?.record;
  const file = db.location();
  if (!file) throw new Error('Notifications need a file-backed profile.');
  const { outbox, stop } = startNotificationOutbox(file, report);
  const notifications = createDesktopNotifications({ db, outbox, extra: messaging.notifications, focus, report, sink: notificationSink(notification, t, report),
    transaction: (work) => sqliteTransaction({ db, work }),
    changed: () => { publishChange({ channel: notificationsChangedChannel }); publishChange({ channel: scheduleChangedChannel }); } });
  for (const command of bindNotificationCommands(notifications, assistantNotifications(tasks))) registry.register(command);
  ipcMain.handle(notificationChannel, async (event, raw: unknown) => {
    assertSender({ event });
    const request = notificationRequest.parse(raw);
    const { action, ...fields } = request;
    const result = await registry.invoke('notification.' + action, action === 'acknowledge' ? request : fields, userCall());
    return result ?? undefined;
  });
  return { ...notifications, close: async () => { try { await notifications.close(); } finally { await stop(); } } };
}

export function bindMessagingNotify({ ports, integrations, values, conversations, ...phonePorts }: Parameters<typeof wirePhoneRuns>[0] & {
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; values: ReturnType<typeof createAppValues>;
  conversations: ReturnType<typeof openChatHistory>['conversations'];
  chat: Parameters<typeof bindIncomingChat>[0]['chat'];
}) {
  const { userData, ipcMain, publishChange } = ports;
  const { db, tasks, packages, mcp, secrets, pluginRefs } = integrations;
  const { selection, chat, assertSender, registry } = phonePorts;
  const report = ports.diagnostics?.record;
  const incoming = bindIncomingChat({ conversations, selection, chat, report });
  const { phone, phoneArtifacts } = wirePhoneRuns({ ports, ...phonePorts });
  const audio = wireAudio({ report, registry, db, values, ipcMain, assertSender, packages, call: mcp.callPlugin, refs: pluginRefs, secrets: vaultStatusUse(secrets),
    changed: () => { publishChange({ channel: audioChannels.changed }); publishChange({ channel: PLUGIN_CHANNELS.changed }); } });
  const messaging = startDesktopMessaging({ db, audio, report, openListener: bindLoopbackWebhook,
    listChannels: () => packages.list().flatMap(({ id, name, bundled, contributions, i18n }) => bundled && contributions?.channel
      ? [{ id, name, config: contributions.channel, i18n }] : []),
    channelEnabled: (id) => packages.enabled({ id }),
    openVault: (input) => bindMessagingVault({ userData, diagnostics: ports.diagnostics, ...input }),
    openPlugin: (input) => bindPluginChannel({ ...input, call: mcp.callPlugin, report }),
    taskApprovals: bindMessagingApprovals({ db, decide: (input) => tasks.runner.decide(input), now: Date.now, report }),
    receive: incoming.receive, phone, usePhoneTasks: () => selection.read()?.agentId !== fastApiId,
    changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }) });
  for (const command of bindMessagingSettingsCommands(messaging)) registry.register(command);
  const request = (raw: unknown) => {
    const input = messagingRequest.parse(raw);
    return registry.invoke('messaging.' + input.action, input, userCall());
  };
  ipcMain.handle(messagingChannel, (event, raw: unknown) => {
    assertSender({ event });
    return request(raw);
  });
  return { incoming, phone, phoneArtifacts, audio, report, messaging: { ...messaging, request } };
}

export function messagingCommands(ports: Omit<Parameters<typeof bindMessageDraftTools>[0], 'approveSend' | 'approveFileSend' | 'files'> & {
  library: DesktopLibrary;
  confirm: ReturnType<typeof bindDesktopConfirmation>;
  phoneArtifacts: ReturnType<typeof wirePhoneRuns>['phoneArtifacts']; scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  const phone = (runId: string) => ports.scopeOf({ runId })?.phone;
  const send = { ...ports, files: bindMessageFiles(ports), approveSend: ports.confirm({ label: 'external message', confirmation: 'Send this exact message to the paired recipient?' }, phone),
    approveFileSend: ports.confirm({ label: 'external message', confirmation: 'Send this exact message and these files to the paired recipient?' }, phone) };
  return [phoneArtifactCommand({ save: ports.phoneArtifacts.save, runFor: (runId) => ports.scopeOf({ runId })?.phone }), ...bindMessageTools(send), ...bindMessageDraftTools(send)];
}

export const wireChannelRuns = bindMessagingNotify;
