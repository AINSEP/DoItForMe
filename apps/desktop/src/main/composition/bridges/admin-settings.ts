import type { ChatFailureReporter, SettingsContribution } from '@difm/contracts';
import { bindPageEntities } from '../../commands/page-entities.ts';
import type { CalendarBinding } from '../slices/calendar.ts';
import type { TrashService } from './admin-storage.ts';
import { createNavModel, DIFM_PANELS, HOME_PANEL_ID, workspacePanels } from '@difm/contracts';
import { type DesktopCommands } from '../../commands/service.ts';
import { registerNavigation } from '../../commands/navigation.ts';
import type { TaskService } from './tasks-persistence.ts';
import { bindLibraryFileActions, type LibraryDialogs } from './library-files.ts';
import { registerAppDataIpc } from '../../app-data-ipc.ts';
import { type DesktopLibrary } from './library-resources.ts';
import type { wireViews } from '../slices/views-design.ts';
import { wireFilesPage } from './files-office.ts';

export function wireAppData({ commands, tasks, views, library, trash, dialogs, calendar, report, ...ports }: Omit<Parameters<typeof registerAppDataIpc>[0], 'views' | 'sidebarGroups'> & {
  commands: DesktopCommands; tasks: TaskService; views: ReturnType<typeof wireViews>; library: DesktopLibrary; trash: TrashService;
  dialogs: LibraryDialogs; report?: ChatFailureReporter; calendar?: CalendarBinding;
}) {
  const fileActions = bindLibraryFileActions({ ...library, tasks, ...dialogs });
  wireFilesPage({ ...ports, library, trash, commands, views, fileActions, report });
  const panels = () => workspacePanels(DIFM_PANELS.filter(({ id }) => id !== 'calendar' || calendar), tasks.types.list(), { saved: views.store.list(), plugins: views.catalog.panels() });
  registerNavigation({ commands, panels, report, lookupEntity: bindPageEntities({ addresses: commands.routeAddresses, registry: commands.registry, calendar, views, taskType: tasks.typeFor }) });
  const sidebar: SettingsContribution<Parameters<typeof registerAppDataIpc>[0]['sidebarGroups']> = {
    id: 'sidebar', section: () => createNavModel({ panels: panels(), defaultPanelId: HOME_PANEL_ID }).groups,
  };
  registerAppDataIpc({ ...ports, views: views.store, sidebarGroups: sidebar.section });
}
