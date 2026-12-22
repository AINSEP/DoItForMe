import { translatedCatalogs } from './translated-catalogs.ts';
import { memoryDiagnosticsEs, trashEs, activityEs, settingsEs, dashboardEs } from '@difm/admin';
import { recoveryEn, recoveryEs } from './recovery-i18n.ts';
import { actionModesEn, actionModesEs, browserEs, chatEs, notificationsEs, schedulesEs, shellEs, workspaceEs } from '@difm/contracts';
import { filesEs, libraryEs } from '@difm/library-media';
import { calendarEs, meetingEs } from '../composition/optional-plugin-locales.ts';
import { slidesEs, pdfEs, pdfsEs, sheetsEs } from '@difm/documents/react';
import { playgroundEs, viewsEs } from '@difm/views-design';
import { notesEs, officeEs } from '@difm/notes-office';
import { skillsEs, pluginsEs, integrationsEs, agentPluginsEs } from '@difm/extensions';
import { audioEs } from '@difm/chat';
import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
import { dialogEs } from './dialog-i18n.ts';
import { shellChromeEs } from './shell-chrome-i18n.ts';
import { examplesEs } from '../examples/examples-i18n.ts';
import { apiKeysEs } from '@difm/secrets-vault';
import { publishedChatEs } from '@difm/chat';
import { secretsEs } from '@difm/secrets-vault';
import { memoryEs } from '@difm/chat';
import { learningEs } from '@difm/learning';
import { messagingEs } from '@difm/messaging-notify';
import { taskRunnerEs, tasksEs } from '@difm/tasks';
import { stickiesEs } from '../pages/stickies/stickies-i18n.ts';

function mergeCatalogs(...catalogs: (Readonly<Record<string, string>> | undefined)[]) {
  return Object.assign(Object.create(null) as Record<string, string>, ...catalogs);
}

// The shell and Dashboard compile without the optional Calendar pages.
const calendarHostEs = {
  'Loading calendar…': 'Cargando calendario…',
  'All day': 'Todo el día',
  'Calendar refresh failed. Showing the last available events.': 'No se pudo actualizar el calendario. Se muestran los últimos eventos disponibles.',
};

const baseDictionaries = {
  // Jini fills {name} with the transport wrapper's tool id (often a bare "Invoke"), so the running label drops it.
  en: mergeCatalogs(SETTINGS_DIALOG_DICTIONARIES.en, actionModesEn, recoveryEn, { 'Running {name}…': 'Working…', Stickies: 'Stickies' }),
  es: mergeCatalogs(
    SETTINGS_DIALOG_DICTIONARIES.es,
    recoveryEs,
    filesEs,
    examplesEs,
    shellEs,
    settingsEs,
    apiKeysEs,
    publishedChatEs,
    chatEs,
    pluginsEs,
    agentPluginsEs,
    integrationsEs,
    secretsEs,
    libraryEs,
    memoryEs,
    learningEs,
    messagingEs,
    notesEs,
    notificationsEs,
    pdfEs,
    pdfsEs,
    sheetsEs,
    schedulesEs,
    calendarHostEs,
    calendarEs,
    taskRunnerEs,
    tasksEs,
    stickiesEs,
    viewsEs,
    audioEs,
    activityEs,
    skillsEs,
    trashEs,
    officeEs,
    slidesEs,
    browserEs,
    dialogEs,
    shellChromeEs,
    playgroundEs,
    workspaceEs,
    actionModesEs,
    meetingEs,
    dashboardEs,
    memoryDiagnosticsEs,
  ),
};

const spanish = mergeCatalogs(translatedCatalogs.es, baseDictionaries.es);
// App messages use their English wording as keys. Partial locales can use that
// wording until a translation is available, with explicit English values taking precedence.
const englishSourceCopy = Object.fromEntries(Object.keys(spanish).map((key) => [key, key]));
const englishFallback = mergeCatalogs(englishSourceCopy, {
  'Move to group': 'Move to group',
  'Reset order': 'Reset order',
  'Moved {name} to {group}.': 'Moved {name} to {group}.',
  'Order reset.': 'Order reset.',
}, baseDictionaries.en);

export const dictionaries: Record<string, Record<string, string>> & { en: Record<string, string> } = {
  en: baseDictionaries.en,
  es: spanish,
  id: mergeCatalogs(englishFallback, translatedCatalogs.id),
  de: mergeCatalogs(englishFallback, translatedCatalogs.de),
  'zh-CN': mergeCatalogs(englishFallback, translatedCatalogs['zh-CN']),
  'zh-TW': mergeCatalogs(englishFallback, translatedCatalogs['zh-TW']),
  'pt-BR': mergeCatalogs(englishFallback, translatedCatalogs['pt-BR']),
  ru: mergeCatalogs(englishFallback, translatedCatalogs.ru),
  fa: mergeCatalogs(englishFallback, translatedCatalogs.fa),
  ar: mergeCatalogs(englishFallback, translatedCatalogs.ar),
  ja: mergeCatalogs(englishFallback, translatedCatalogs.ja),
  ko: mergeCatalogs(englishFallback, translatedCatalogs.ko),
  pl: mergeCatalogs(englishFallback, translatedCatalogs.pl),
  hu: mergeCatalogs(englishFallback, translatedCatalogs.hu),
  fr: mergeCatalogs(englishFallback, translatedCatalogs.fr),
  uk: mergeCatalogs(englishFallback, translatedCatalogs.uk),
  tr: mergeCatalogs(englishFallback, translatedCatalogs.tr),
  th: mergeCatalogs(englishFallback, translatedCatalogs.th),
  it: mergeCatalogs(englishFallback, translatedCatalogs.it),
  hi: mergeCatalogs(englishFallback, translatedCatalogs.hi),
  ur: mergeCatalogs(englishFallback, translatedCatalogs.ur),
  bn: mergeCatalogs(englishFallback, translatedCatalogs.bn),
};
