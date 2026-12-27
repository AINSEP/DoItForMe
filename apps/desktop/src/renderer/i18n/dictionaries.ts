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

export const dictionaries = {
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
    {
      Observability: 'Observabilidad',
      'Run observability self-test': 'Ejecutar autoprueba de observabilidad',
      'Observability self-test passed ({id}).': 'La autoprueba de observabilidad se completó correctamente ({id}).',
      'Observability self-test did not pass ({id}).': 'La autoprueba de observabilidad falló ({id}).',
      'Observability self-test could not run.': 'No se pudo ejecutar la autoprueba de observabilidad.',
    },
  ),
};
