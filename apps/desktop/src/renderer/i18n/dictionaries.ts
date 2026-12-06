import { calendarEs } from '../../features/calendar/renderer/index.ts';
import { meetingEs } from '../../features/meeting/renderer/index.ts';
import { actionModesEn, actionModesEs } from '../pages/action-modes/action-modes-i18n.ts';
import { slidesEs } from '../pages/slides/slides-i18n.ts';
import { designEs } from '../pages/design/design-i18n.ts';
import { officeEs } from '../pages/office/office-i18n.ts';
import { trashEs } from '../pages/trash-i18n.ts';
import { filesEs } from '../../features/files/renderer/index.ts';
import { skillsEs } from '../pages/skills/skills-i18n.ts';
import { activityEs } from '../pages/activity-i18n.ts';
import { audioEs } from '../audio/audio-i18n.ts';
import { SETTINGS_DIALOG_DICTIONARIES } from '@jini-ai/ui';
import { dialogEs } from './dialog-i18n.ts';
import { playgroundEs } from '../pages/playground/playground-i18n.ts';
import { workspaceEs } from '../pages/workspace/workspace-i18n.ts';
import { notesEs } from '../pages/notes/notes-i18n.ts';
import { settingsEs } from '../pages/settings-i18n.ts';
import { shellEs } from './shell-i18n.ts';
import { apiKeysEs } from '../components/api-keys/api-keys-i18n.ts';
import { chatEs } from '../components/chat-i18n.ts';
import { publishedChatEs } from '../components/published-chat-i18n.ts';
import { pluginsEs } from '../pages/plugins-i18n.ts';
import { integrationsEs } from '../pages/integrations-i18n.ts';
import { viewsEs } from '../views/views-i18n.ts';
import { secretsEs } from '../pages/secrets-i18n.ts';
import { agentPluginsEs } from '../pages/agent-plugins/agent-plugins-i18n.ts';
import { libraryEs } from '../pages/library/library-i18n.ts';
import { memoryEs } from '../pages/memory/memory-i18n.ts';
import { messagingEs } from '../pages/messaging/messaging-i18n.ts';
import { notificationsEs } from '../pages/notifications/notifications-i18n.ts';
import { pdfEs } from '../pages/pdf/pdf-i18n.ts';
import { pdfsEs } from '../pages/pdfs/pdfs-i18n.ts';
import { schedulesEs } from '../pages/schedules/schedules-i18n.ts';
import { sheetsEs } from '../pages/sheets/sheets-i18n.ts';
import { taskRunnerEs } from '../pages/task-runner/task-runner-i18n.ts';
import { stickiesEs } from '../pages/stickies/stickies-i18n.ts';
import { tasksEs } from '../pages/tasks/tasks-i18n.ts';
import { browserEs } from '../web/browser-i18n.ts';
import { dashboardEs } from '../pages/dashboard-i18n.ts';

function mergeCatalogs(...catalogs: (Readonly<Record<string, string>> | undefined)[]) {
  return Object.assign(Object.create(null) as Record<string, string>, ...catalogs);
}

export const dictionaries = {
  // Jini fills {name} with the transport wrapper's tool id (often a bare "Invoke"), so the running label drops it.
  en: mergeCatalogs(SETTINGS_DIALOG_DICTIONARIES.en, actionModesEn, { 'Running {name}…': 'Working…' }),
  es: mergeCatalogs(
    SETTINGS_DIALOG_DICTIONARIES.es,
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
  ),
};
