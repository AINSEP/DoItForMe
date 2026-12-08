import { memoryDiagnosticsEs } from '@difm/admin';
import { recoveryEn, recoveryEs } from './recovery-i18n.ts';
import { actionModesEn, actionModesEs, browserEs, chatEs, notificationsEs, schedulesEs, shellEs, workspaceEs } from '@difm/contracts';
import { filesEs, libraryEs } from '@difm/library-media';
import { calendarEs, meetingEs } from '../composition/optional-plugin-locales.ts';
import { slidesEs } from '../pages/slides/slides-i18n.ts';
import { designEs } from '../pages/design/design-i18n.ts';
import { notesEs, officeEs } from '@difm/notes-office';
import { trashEs } from '../pages/trash-i18n.ts';
import { skillsEs } from '../pages/skills/skills-i18n.ts';
import { activityEs } from '../pages/activity-i18n.ts';
import { audioEs } from '../audio/audio-i18n.ts';
import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
import { dialogEs } from './dialog-i18n.ts';
import { playgroundEs } from '../pages/playground/playground-i18n.ts';
import { settingsEs } from '../pages/settings-i18n.ts';
import { apiKeysEs } from '../components/api-keys/api-keys-i18n.ts';
import { publishedChatEs } from '../components/published-chat-i18n.ts';
import { pluginsEs } from '../pages/plugins-i18n.ts';
import { integrationsEs } from '../pages/integrations-i18n.ts';
import { viewsEs } from '../views/views-i18n.ts';
import { secretsEs } from '@difm/secrets-vault';
import { agentPluginsEs } from '../pages/agent-plugins/agent-plugins-i18n.ts';
import { memoryEs } from '@difm/chat';
import { messagingEs } from '@difm/messaging-notify';
import { pdfEs } from '../pages/pdf/pdf-i18n.ts';
import { pdfsEs } from '../pages/pdfs/pdfs-i18n.ts';
import { sheetsEs } from '../pages/sheets/sheets-i18n.ts';
import { taskRunnerEs } from '../pages/task-runner/task-runner-i18n.ts';
import { stickiesEs } from '../pages/stickies/stickies-i18n.ts';
import { tasksEs } from '../pages/tasks/tasks-i18n.ts';
import { dashboardEs } from '../pages/dashboard-i18n.ts';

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
  en: mergeCatalogs(SETTINGS_DIALOG_DICTIONARIES.en, actionModesEn, recoveryEn, { 'Running {name}…': 'Working…' }),
  es: mergeCatalogs(
    SETTINGS_DIALOG_DICTIONARIES.es,
    recoveryEs,
    filesEs,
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
    designEs,
    browserEs,
    dialogEs,
    playgroundEs,
    workspaceEs,
    actionModesEs,
    meetingEs,
    dashboardEs,
    memoryDiagnosticsEs,
  ),
};
