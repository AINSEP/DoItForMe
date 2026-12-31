import { useNativeDialog } from '@jini-ai/ui-kit/react/native';
import { useI18n, useT } from '@jini-ai/ui';
import { Button, ConfirmDialog } from '@jini-ai/ui-kit/react';
import type { AdminUi } from '@difm/admin/react';
import { useFormats } from '../i18n/index.ts';
import { pluginTranslator } from '../i18n/plugin-text.ts';
import { locales } from '../i18n/locales.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { WorkspaceDialog, DialogX } from '../shared/WorkspaceDialog.tsx';
import { Disclosure } from '../components/Disclosure.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { VaultSecretInput } from '@difm/secrets-vault/react';
import { ApiKeysDialog } from './vault-ui.tsx';
import { InlinePageTabs } from '../pages/InlinePageTabs.tsx';
import { themeChoices, themeModes } from '../components/ThemePicker.tsx';
import { agentControl } from '../page-publication.ts';
import { usePageTab } from '../hooks/use-page-tab.ts';

export const adminUi: AdminUi = {
  Button, ConfirmDialog, useNativeDialog,
  useI18n, useT, useFormats, pluginTranslator, locales, Glyph, IconButton, EmptyState, PageHeading, DialogX,
  Disclosure, TabBar, TabPanel, VaultSecretInput, ApiKeysDialog, InlinePageTabs, themeChoices, themeModes, agentControl,
  WorkspaceModal: WorkspaceDialog, usePageTab,
};
