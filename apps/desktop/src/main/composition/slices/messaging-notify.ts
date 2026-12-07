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
import { phoneRunsChanged } from '../../../contracts/phone-runs.ts';
import { bindPhoneArtifacts } from '../../phone-artifacts.ts';
import { createPhoneRunStore } from '../../phone-run-store.ts';
import { bindIncomingChat } from '../../messaging-chat.ts';
import { bindPhoneChat, phoneResultLink } from '../../phone-chat.ts';
import { createDesktopNotifications, registerNotificationIpc } from '../../notifications-wiring.ts';
import { registerPhoneRunIpc } from '../../../features/tasks-run/main/index.ts';
import { PLUGIN_CHANNELS } from '../../../contracts/plugins.ts';
import { nativeText } from '../../localized-dialog.ts';
import { createAppValues } from '../../app-values.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { createChatDatabase } from '../../chat-database.ts';
import { type DesktopChat } from '../../desktop-chat-main.ts';
import { createAgentSelectionStore } from '../../desktop-agent-selection.ts';
import { startDesktopLibrary } from '../bridges/library-resources.ts';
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

function wirePhoneRuns({ ports, db, library, history, selection, chat, assertSender, registry, navigate }: {
  ports: ServicePorts; db: ReturnType<typeof createChatDatabase>['db']; library: Awaited<ReturnType<typeof startDesktopLibrary>>;
  history: ReturnType<typeof openChatHistory>['historyReady']; selection: ReturnType<typeof createAgentSelectionStore>;
  chat: () => Promise<DesktopChat>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; registry: DesktopRegistry; navigate: (href: string) => void;
}) {
  const store = createPhoneRunStore({ db, changed: () => ports.publishChange({ channel: phoneRunsChanged }) });
  const phoneArtifacts = bindPhoneArtifacts({ ...library, store });
  const link = phoneResultLink({ configured: ports.env['DIFM_PHONE_RESULT_URL'], browser: ports.browserUrl });
  const phone = bindPhoneChat({ store, selection, chat, history, artifacts: phoneArtifacts, link });
  registerPhoneRunIpc({ registry, ipcMain: ports.ipcMain, assertSender, store, incoming: phone, navigate });
  return { phone, phoneArtifacts };
}

export function wireChannelRuns({ ports, integrations, values, conversations, ...phonePorts }: Parameters<typeof wirePhoneRuns>[0] & {
  integrations: Awaited<ReturnType<typeof createDesktopIntegrations>>; values: ReturnType<typeof createAppValues>;
  conversations: ReturnType<typeof openChatHistory>['conversations'];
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
  phoneArtifacts: ReturnType<typeof bindPhoneArtifacts>; scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  return [ports.phoneArtifacts.commandForRun((runId) => ports.scopeOf({ runId })?.phone), ...bindMessageTools(ports)];
}
