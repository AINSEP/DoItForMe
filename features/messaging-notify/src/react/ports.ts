import type { ComponentPropsWithRef, ComponentType, ReactNode, FormEventHandler } from 'react';
import type { useI18n, useT } from '@jini-ai/ui';
import type { DesktopNotificationPreferences, MessageDraftView, MessagingAction, MessagingChannelView, MessagingSettings, NotificationInbox, NotificationPermission, PluginCatalogs, notificationPreferenceUpdate } from '@difm/contracts';
import type { z } from 'zod';
type Subscription = { onChanged: (input: { listener: () => void }) => () => void };
export type NotificationReads = Subscription & { inbox: () => Promise<NotificationInbox> };
export type PreferenceReads = Subscription & { preferences: () => Promise<DesktopNotificationPreferences> };
export type InboxActions = { acknowledge: (token: string) => Promise<unknown> };
export type BellAction = { action: 'read'; id?: string } | { action: 'retry'; id: string };

type Translation = { useT: typeof useT };

export type MessageDraftControls = {
  list: () => Promise<{ drafts: MessageDraftView[] }>;
  edit: (input: { id: string; revision: number; text: string }) => Promise<unknown>;
  cancel: (input: { id: string; revision: number }) => Promise<unknown>;
};

export type MessagingControls = {
  drafts: MessageDraftControls;
  list: () => Promise<MessagingChannelView[]>;
  status: (id: string) => Promise<MessagingSettings>;
  configure: (id: string, action: Exclude<MessagingAction, { action: 'status' }>) => Promise<MessagingSettings>;
};

export type MessagingUi = Translation & {
  usePluginText: (catalogs?: PluginCatalogs) => ReturnType<typeof useT>;
  useFormats: () => { t: ReturnType<typeof useT>; date: (date: Date, options?: Intl.DateTimeFormatOptions) => string };
  useMessaging: (input: { bridge: MessagingControls; id: string }) => {
    status: MessagingSettings | undefined; error: string; busy: boolean; run: (input: Exclude<MessagingAction, { action: 'status' }>) => Promise<void>;
  };
  useMessagingList: (bridge?: MessagingControls) => { channels: MessagingChannelView[] | undefined; error: string; retry: () => void };
  useMessageDrafts: (controls: MessageDraftControls) => {
    drafts: MessageDraftView[]; error: string; busy: boolean; save: (input: { id: string; revision: number; text: string }) => Promise<boolean>;
    cancel: (input: { id: string; revision: number }) => Promise<boolean>;
  };
  openSetupLink: (url: string) => void;
  WorkspaceDialog: ComponentType<{ title: string; onClose: () => void; pending: boolean; children: ReactNode }>;
  DialogForm: ComponentType<{ children: ReactNode; actions: ReactNode; onSubmit: FormEventHandler<HTMLFormElement> }>;
  VaultSecretInput: ComponentType<ComponentPropsWithRef<'input'> & { label: string; toggleLabels: { show: string; hide: string } }>;
};

export type NotificationSettingsUi = Translation & {
  useDesktopPermission: (ui: Pick<NotificationSettingsUi, 'permission'>) => { state: NotificationPermission | undefined; error: string };
  usePreferences: (reads: PreferenceReads | undefined) => { initial: DesktopNotificationPreferences | undefined; error: string; retry: () => void };
  permission: () => Promise<NotificationPermission>;
  openSettings: () => Promise<{ opened: boolean }>;
  save: (preferences: z.input<typeof notificationPreferenceUpdate>) => Promise<unknown>;
  test: () => Promise<unknown>;
};

export type BellUi = Translation & InboxActions & {
  useI18n: typeof useI18n;
  useNotificationInbox: (input: { reads: NotificationReads; setOpen: (open: boolean) => void; actions: InboxActions }) =>
    { snapshot: NotificationInbox | undefined; error: string; report: (message: string) => void };
  shortUrl: (url: string) => string;
  IconButton: ComponentType<Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & { label: string; icon: string }>;
  setOpen: (open: boolean) => Promise<unknown>;
  act: (request: BellAction) => Promise<unknown>;
};
