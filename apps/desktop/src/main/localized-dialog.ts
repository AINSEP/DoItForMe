import { actionModesEs } from '../renderer/pages/action-modes/action-modes-i18n.ts';
import type { BrowserWindow, Dialog, MessageBoxOptions, OpenDialogOptions, SaveDialogOptions } from 'electron';
import { displaySettings } from '../contracts/app-data.ts';
import { confirmationTitle } from '../renderer/i18n/confirmation-text.ts';
import { shellEs } from '../renderer/i18n/shell-i18n.ts';
import { chatEs } from '../renderer/components/chat-i18n.ts';
import { libraryEs } from '../renderer/pages/library/library-i18n.ts';
import { notificationsEs } from '../renderer/pages/notifications/notifications-i18n.ts';
import { browserEs } from '../renderer/web/browser-i18n.ts';
import { workspaceEs } from '../renderer/pages/workspace/workspace-i18n.ts';
import { schedulesEs } from '../renderer/pages/schedules/schedules-i18n.ts';
import type { AppValues } from './app-values.ts';

const spanish: Readonly<Record<string, string>> = { ...shellEs, ...chatEs, ...libraryEs, ...notificationsEs, ...browserEs, ...workspaceEs, ...actionModesEs, ...schedulesEs };
type NativeDialogs = Pick<Dialog, 'showMessageBox' | 'showOpenDialog' | 'showSaveDialog'>;

export function nativeLocale(values: AppValues, systemLocale: () => string) {
  const preference = displaySettings.shape.locale.safeParse(values.read({ key: 'locale' })).data;
  return preference && preference !== 'system' ? preference : systemLocale();
}

export function nativeText(values: AppValues, systemLocale: () => string) {
  return (key: string, vars?: Record<string, string>) => {
    const locale = nativeLocale(values, systemLocale);
    const template = /^es(?:-|$)/iu.test(locale) && Object.hasOwn(spanish, key) ? spanish[key] ?? key : key;
    return template.replace(/\{(\w+)\}/gu, (match, name: string) => vars?.[name] ?? match);
  };
}

export function bindLocalizedDialogs(dialog: NativeDialogs, t: ReturnType<typeof nativeText>): NativeDialogs {
  return {
    showMessageBox: (window: BrowserWindow, options?: MessageBoxOptions) => dialog.showMessageBox(window, {
      ...options, title: options?.title && confirmationTitle(options.title, t),
      message: options?.message ? t(options.message) : '', buttons: options?.buttons?.map((button) => t(button)),
    }),
    showOpenDialog: (window: BrowserWindow, options?: OpenDialogOptions) => dialog.showOpenDialog(window, {
      ...options, title: options?.title && t(options.title), buttonLabel: options?.buttonLabel && t(options.buttonLabel),
      filters: options?.filters?.map((filter) => ({ ...filter, name: t(filter.name) })),
    }),
    showSaveDialog: (window: BrowserWindow, options?: SaveDialogOptions) => dialog.showSaveDialog(window, {
      ...options, title: options?.title && t(options.title), buttonLabel: options?.buttonLabel && t(options.buttonLabel),
      filters: options?.filters?.map((filter) => ({ ...filter, name: t(filter.name) })),
    }),
  } as NativeDialogs;
}
