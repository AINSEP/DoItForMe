import type { ComponentType } from 'react';
import type { I18nContextValue } from '@jini-ai/ui';
import type { ApiKeysBridge, PluginCatalogs } from '@difm/contracts';
import type { ApiKeyProvider } from '../../core/api-key-providers.ts';
import type { VaultDialogUi } from '../ports.ts';

export type KeyTranslate = I18nContextValue['t'];
export type ApiKeyActions = {
  list: ApiKeysBridge['list'];
  update: ApiKeysBridge['update'];
  test: ApiKeysBridge['test'];
  open: ApiKeysBridge['open'];
  onOpen: ApiKeysBridge['onOpen'];
};

export type ApiKeyUi = {
  useT(): KeyTranslate;
  useFormats(): { t: KeyTranslate; list(values: readonly string[]): string };
  usePluginText(catalogs: PluginCatalogs | undefined): KeyTranslate;
  Glyph: ComponentType<{ name: string }>;
  WorkspaceDialog: VaultDialogUi['WorkspaceDialog'];
  WorkspaceConfirmation: VaultDialogUi['WorkspaceConfirmation'];
  providers: readonly ApiKeyProvider[];
};
