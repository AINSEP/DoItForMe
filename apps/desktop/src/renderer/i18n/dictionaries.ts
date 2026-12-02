import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
import { notesEs } from '../pages/notes/notes-i18n.ts';
import { playgroundEs } from '../pages/playground/playground-i18n.ts';
import { settingsEs } from '../pages/settings-i18n.ts';
import { dialogEs } from './dialog-i18n.ts';
import { workspaceEs } from '../pages/workspace/workspace-i18n.ts';
import { shellEs } from './shell-i18n.ts';

export const dictionaries = {
  en: SETTINGS_DIALOG_DICTIONARIES.en ?? {},
  es: { ...SETTINGS_DIALOG_DICTIONARIES.es, ...shellEs, ...settingsEs, ...notesEs, ...dialogEs, ...playgroundEs, ...workspaceEs },
};
