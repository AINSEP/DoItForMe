import { useMemo, type ReactNode } from 'react';
import { useI18n, useT } from '@jini-ai/ui';
import type { MessagingBridge, MessagingChannelView, NotificationsBridge, SettingsContribution } from '@difm/contracts';
import { ChannelSetupHelp as Help, MessagingSettings as Messaging, NotificationSettings as Settings, NotificationBell as Bell,
  useDesktopPermission, useMessageDrafts, useMessaging, useMessagingList, useNotificationInbox, usePreferences,
  type BellUi, type MessagingControls, type MessagingUi, type NotificationSettingsUi } from '@difm/messaging-notify/react';
import { invoke, readBridge } from '../bridge.ts';
import { VaultSecretInput } from '@difm/secrets-vault/react';
import { useFormats } from '../i18n/index.ts';
import { usePluginText } from '../i18n/plugin-text.ts';
import { WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { shortUrl } from '../components/LinkedText.tsx';
import { operationError } from '../shared/operation-error.ts';
import { PageErrorBoundary } from '../diagnostics/boundaries.tsx';
import { rendererRecovery } from '../diagnostics/port.ts';
import { openBrowserLink } from '../external-link.ts';

const errorText = (error: unknown) => operationError({ error, fallback: 'The task operation could not finish.' });

function openSetupLink(url: string) {
  if (!readBridge({ win: window })?.commands) return openBrowserLink(url);
  void invoke('chat.openPublicLink', { url }).catch((error: unknown) => {
    // The command records the failure. The browser link remains available to the owner.
    if (error instanceof Error) openBrowserLink(url);
  });
}

const messagingUi: MessagingUi = { useT, useFormats, usePluginText, useMessaging, useMessagingList, useMessageDrafts, WorkspaceDialog, VaultSecretInput, openSetupLink };
const settingsUi: NotificationSettingsUi = { useT, useDesktopPermission, usePreferences, errorText,
  permission: () => invoke('notification.permission', {}),
  openSettings: () => invoke('notification.openSettings', {}),
  test: () => invoke('notification.test', {}),
  save: (preferences) => invoke('notification.save', { preferences }),
};
const bellUi: BellUi = { useT, useI18n, useNotificationInbox, IconButton, shortUrl, errorText,
  acknowledge: (token) => invoke('notification.acknowledge', { action: 'acknowledge', token }),
  setOpen: (open) => invoke('notification.setOpen', { open }),
  act: (request) => request.action === 'retry'
    ? invoke('notification.retry', { id: request.id })
    : invoke('notification.read', request.id ? { id: request.id } : {}),
};

export function ChannelSetupHelp(props: NonNullable<MessagingChannelView['setupHelp']>) {
  return <Help {...props} open={openSetupLink} />;
}

function MessagingSettings({ bridge }: { bridge?: MessagingBridge }) {
  const commands = useMemo<MessagingControls | undefined>(() => bridge && ({
    list: bridge.list,
    drafts: {
      list: () => invoke('messaging.draft.list', {}),
      edit: (input) => invoke('messaging.draft.edit', input),
      cancel: (input) => invoke('messaging.draft.cancel', input),
    },
    status: (id) => bridge.request({ action: 'status', id }),
    configure: (id, input) => {
      switch (input.action) {
        case 'pair': return invoke('messaging.pair', { ...input, id });
        case 'unpair': return invoke('messaging.unpair', { ...input, id });
        case 'disconnect': return invoke('messaging.disconnect', { ...input, id });
        case 'connect': return invoke('messaging.connect', { ...input, id });
      }
    },
  }), [bridge]);
  return <PageErrorBoundary port={rendererRecovery} screen="messaging"><Messaging bridge={commands} ui={messagingUi} /></PageErrorBoundary>;
}

function NotificationSettings({ bridge }: { bridge?: NotificationsBridge }) {
  const reads = useMemo(() => bridge && ({
    preferences: () => bridge.request({ action: 'preferences' }),
    onChanged: bridge.onChanged,
  }), [bridge]);
  return <PageErrorBoundary port={rendererRecovery} screen="notifications"><Settings reads={reads} ui={settingsUi} /></PageErrorBoundary>;
}

export function NotificationBell({ bridge }: { bridge: NotificationsBridge }) {
  const reads = useMemo(() => ({
    inbox: () => bridge.request({ action: 'inbox' }),
    onChanged: bridge.onChanged,
  }), [bridge]);
  return <PageErrorBoundary port={rendererRecovery} screen="notifications"><Bell reads={reads} ui={bellUi} /></PageErrorBoundary>;
}

type Section = { id: string; label: string; icon: ReactNode; panel: ReactNode };

export function messagingNotifySettings({ messaging, notifications, t }: {
  messaging?: MessagingBridge; notifications?: NotificationsBridge; t: ReturnType<typeof useT>;
}) {
  const notification: SettingsContribution<Section> = { id: 'notifications', section: {
    id: 'notifications', label: t('Notifications'), icon: <Glyph name="notification-3-line" />, panel: <NotificationSettings bridge={notifications} />,
  } };
  const channel: SettingsContribution<Section> = { id: 'messaging', section: {
    id: 'messaging', label: t('Messaging'), icon: <Glyph name="chat-3-line" />, panel: <MessagingSettings bridge={messaging} />,
  } };
  return { notification, channel };
}
