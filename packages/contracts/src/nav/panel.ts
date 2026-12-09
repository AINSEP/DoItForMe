import type { AdminPanel } from '@jini-ai/admin/core';
import type { PluginPageEntry } from '../plugin-page.ts';

/** Page metadata used by the toolbar and fallback view. */
export interface PageContent {
  readonly title: string;
  readonly summary: string;
  readonly toolbarIcon?: string;
  readonly savedViewId?: string;
  readonly pluginPage?: PluginPageEntry;
  readonly taskView?: { inbox: boolean; typeId?: string };
}

export type DifmPanel = AdminPanel<PageContent> & { readonly path?: string };
