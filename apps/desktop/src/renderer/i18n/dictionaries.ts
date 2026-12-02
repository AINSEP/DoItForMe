import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
import { notesEs } from '../pages/notes/notes-i18n.ts';
import { settingsEs } from '../pages/settings-i18n.ts';
import { workspaceEs } from '../pages/workspace/workspace-i18n.ts';
import { shellEs } from './shell-i18n.ts';

export const dictionaries = {
  en: SETTINGS_DIALOG_DICTIONARIES.en ?? {},
  es: { ...SETTINGS_DIALOG_DICTIONARIES.es, ...shellEs, ...settingsEs, ...notesEs, ...workspaceEs },
};
