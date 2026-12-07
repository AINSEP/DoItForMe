import { wirePhoneRuns } from '../bridges/phone-chat.ts';
import { phoneArtifactCommand } from '@difm/chat/tools';
import { vaultStatusUse } from '../bridges/vault-ports.ts';
import { bindMessageTools } from '../../messaging-tools.ts';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { type DesktopRegistry } from '../../commands/service.ts';
import { fastApiId } from '../../../contracts/fast-api.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { notificationsChangedChannel } from '../../../contracts/notifications.ts';
import { audioChannels } from '../../../contracts/audio.ts';
import { wireAudio } from '../../audio.ts';
import { startDesktopMessaging } from '../../messaging-wiring.ts';
import { bindIncomingChat } from '../../messaging-chat.ts';
import { createDesktopNotifications, registerNotificationIpc } from '../../notifications-wiring.ts';
import { PLUGIN_CHANNELS } from '../../../contracts/plugins.ts';
import { nativeText } from '../../localized-dialog.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { scheduleChangedChannel } from '../../../contracts/schedules.ts';
import type { ServicePorts } from '../ports.ts';
import type { openChatHistory } from './chat.ts';
import type { createDesktopIntegrations } from '../integrations.ts';

export function wireDesktopNotifications({ db, messaging, assertSender, registry, t, ...ports }: ServicePorts & {
  registry: DesktopRegistry; db: ReturnType<typeof openDesktopDatabase>['db']; messaging: ReturnType<typeof startDesktopMessaging>;
  t?: ReturnType<typeof nativeText>;
  assertSender: (input: { event: IpcMainInvokeEvent }) => void;
}) {
  const { ipcMain, publishChange, focus, notification } = ports;
  const host = 'native' in notification ? { native: { ...notification.native, t } } : notification;
  const notifications = createDesktopNotifications({ db, extra: messaging.notifications, focus,
    changed: () => { publishChange({ channel: notificationsChangedChannel }); publishChange({ channel: scheduleChangedChannel }); }, ...host });
  registerNotificationIpc({ ipcMain, notifications, assertSender, registry });
  return notifications;
}

export function wireChannelRuns({ ports, integrations, values, conversations, ...phonePorts }: Parameters<typeof wirePhoneRuns>[0] & {
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; values: ReturnType<typeof createAppValues>;
  conversations: ReturnType<typeof openChatHistory>['conversations'];
  chat: Parameters<typeof bindIncomingChat>[0]['chat'];
}) {
  const { userData, ipcMain, publishChange } = ports;
  const { db, tasks, packages, mcp, secrets, pluginRefs } = integrations;
  const { selection, chat, assertSender, registry } = phonePorts;
  const incoming = bindIncomingChat({ conversations, selection, chat });
  const { phone, phoneArtifacts } = wirePhoneRuns({ ports, ...phonePorts });
  const audio = wireAudio({ registry, db, values, ipcMain, assertSender, packages, call: mcp.callPlugin, refs: pluginRefs, secrets: vaultStatusUse(secrets),
    changed: () => { publishChange({ channel: audioChannels.changed }); publishChange({ channel: PLUGIN_CHANNELS.changed }); } });
  const messaging = startDesktopMessaging({ registry, db, userData, tasks, ipcMain, assertSender, packages, call: mcp.callPlugin, audio,
    receive: incoming.receive, phone, usePhoneTasks: () => selection.read()?.agentId !== fastApiId,
    changed: () => publishChange({ channel: PLUGIN_CHANNELS.changed }) });
  return { incoming, phone, phoneArtifacts, audio, messaging };
}

export function messagingCommands(ports: Parameters<typeof bindMessageTools>[0] & {
  phoneArtifacts: ReturnType<typeof wirePhoneRuns>['phoneArtifacts']; scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  return [phoneArtifactCommand({ save: ports.phoneArtifacts.save, runFor: (runId) => ports.scopeOf({ runId })?.phone }), ...bindMessageTools(ports)];
}
