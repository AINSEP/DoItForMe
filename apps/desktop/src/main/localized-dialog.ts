import { interpolate } from '@jini-ai/core/text';
import { actionModesEs, browserEs, chatEs, confirmationTitle, notificationsEs, schedulesEs, shellEs, workspaceEs } from '@difm/contracts';
import { libraryEs } from '@difm/library-media';
import type { BrowserWindow, Dialog, MessageBoxOptions, OpenDialogOptions, SaveDialogOptions } from 'electron';
import { displaySettings } from '../contracts/app-data.ts';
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
    if (!vars) return template;
    return interpolate({ template, vars: new Proxy({}, {
      has: () => true,
      get: (_target, name) => Reflect.get(vars, name) ?? `{${String(name)}}`,
    }) });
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
