import type { ComponentProps } from 'react';
import type { DifmBridge } from '../../contracts/bridge.ts';
import type { useViewerSession } from '../composition/files.ts';
import type { DifmPanel } from '@difm/contracts';
import type { useSavedViews } from '../views/ViewsPage.tsx';
import type { useInterfacePreferences } from '../hooks/use-interface-preferences.ts';
import { PageSectionContext } from '../components/page-section.ts';
import { ExampleDraftContext, ExamplePageContext } from '../examples/ExamplesBlock.tsx';
import { PageContentRecovery, type RecoveryPort } from '../diagnostics/boundaries.tsx';
import { workspacePagePublication } from '../page-publication.ts';
import { renderActivePage, renderFileWorkspace } from './workspace-viewers.tsx';
import { WorkspacePage, type WorkspaceSettings } from './WorkspacePage.tsx';

type SettingsPorts = 'canScan' | 'notifications' | 'messaging' | 'audio' | 'secrets' | 'backups' | 'trash';

type WorkspaceContentProps = {
  activeId: string;
  panel: DifmPanel;
  pageSection?: string;
  recovery: RecoveryPort;
  secretsVersion: number;
  viewer: ReturnType<typeof useViewerSession>;
  hasFilePage: boolean;
  bridge?: DifmBridge;
  saved: ReturnType<typeof useSavedViews>;
  tasks: Omit<ComponentProps<typeof WorkspacePage>['tasks'], 'bridge'>;
  settings: Omit<WorkspaceSettings, SettingsPorts> & Pick<ReturnType<typeof useInterfacePreferences>, 'folderTree'>;
  /** "Use this" on a labeled example; absent without chat. */
  draftExample?: (prompt: string) => void;
};

export function WorkspaceContent({ activeId, panel, pageSection, recovery, secretsVersion, viewer, hasFilePage, bridge, saved, tasks, settings, draftExample }: WorkspaceContentProps) {
  const { views, activity, phoneRuns, chat, pdf, memory, notes, library, schedules, calendar, notifications, messaging, audio, secrets, backups, trash } = bridge ?? {};
  // Stickies is a panel of the Tasks page, with its own examples.
  const examplePage = panel.id === 'stickies' || new URLSearchParams(location.hash.split('?')[1]).get('panel') === 'stickies' ? 'stickies' : activeId;
  return <PageSectionContext.Provider value={pageSection}><ExamplePageContext.Provider value={examplePage}><ExampleDraftContext.Provider value={draftExample}>
    <PageContentRecovery route={activeId} port={recovery} resetKey={secretsVersion} viewer={hasFilePage}
      publication={workspacePagePublication.revision} render={() => renderActivePage({ activeId, panel, bridge, views, saved,
        filePage: renderFileWorkspace(bridge, viewer, saved, settings.folderTree),
      }) ?? <WorkspacePage panel={panel} {...{ pdf, schedules, calendar, library, memory, notes, chat, activity, phoneRuns }}
        tasks={{ bridge: bridge?.tasks, ...tasks }} context={{ ...settings, canScan: Boolean(chat), notifications, messaging, audio, secrets, backups, trash }} />} />
  </ExampleDraftContext.Provider></ExamplePageContext.Provider></PageSectionContext.Provider>;
}
