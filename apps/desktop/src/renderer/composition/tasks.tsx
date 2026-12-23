import type { EventLinkDispositionResult, EventLinkOverview, EventLinksUiBridge } from '@difm/tasks';
import type { EventLinkDesktopBridge } from '../../contracts/event-links.ts';
import { StickiesRoute } from './stickies.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { useI18n, useT } from '@jini-ai/ui';
import { ConfirmDialog } from '@jini-ai/ui-kit/react';
import type { ComponentProps } from 'react';
import { TasksPage, ActionItemsPage, MeetingActionReview, SchedulesPage, PriorityField, PriorityIndicator, type TaskUi, type TaskLibrary } from '@difm/tasks/react';
import { TaskFiles } from '@difm/library-media/react';
import { ActionRunModes } from './extensions.tsx';
import { invoke, libraryViewActions, readBridge, requestSchedule } from '../bridge.ts';
import { agentControl } from '../page-publication.ts';
import { replacePageHash } from '../page-history.ts';
import { useFormats } from '../i18n/index.ts';
import { diagnostic } from '../i18n/diagnostics.ts';
import { pluginTranslator, usePluginText } from '../i18n/plugin-text.ts';
import { useTaskAction, useTaskQuery } from '../shared/task-query.ts';
import { taskError } from '../shared/operation-error.ts';
import { linkHref, notesError, useNotesRead } from '../shared/notes.ts';
import { usePageHash, useNotificationParameter } from '../shared/page-hash.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { DialogForm, WorkspaceConfirmation, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';
import { importMessage, type LibrarySurface } from '../shared/library-ui.ts';
import { Disclosure } from '../components/Disclosure.tsx';
import { useAgentInventory } from '../hooks/use-agent-inventory.ts';
import { usePageTab } from '../hooks/use-page-tab.ts';
import { pageContextMarks } from './page-context.ts';
import { openLibraryFile } from './files.ts';
import { reviewReference } from '../../contracts/messaging.ts';
import { RecordBacklinks, TaskArtifactContent, TaskFieldValue } from './notes-task-links.tsx';

function LinkedFiles({ library, taskId }: { library: TaskLibrary; taskId: string }) {
  return <TaskFiles library={library} actions={libraryViewActions(library)} taskId={taskId}
    openFile={openLibraryFile} importMessage={importMessage} />;
}

const priorityUi = { Glyph, useT };

const ui = {
  useI18n, useT, useFormats, pluginTranslator, usePluginText, useTaskAction, useTaskQuery, usePageHash, useNotificationParameter,
  useAgentInventory, usePageTab, useNotesRead, replacePageHash, invoke, requestSchedule, pageEntity: pageContextMarks.entity, pageTab: pageContextMarks.tab, agentControl, diagnostic, taskError,
  notesError, linkHref, reviewReference, Glyph, IconButton, EmptyState, PageHeading, ConfirmDialog, DialogForm, WorkspaceConfirmation, WorkspaceDialog,
  Disclosure, ActionRunModes, TabBar, TabPanel, StickiesBoard: StickiesRoute,
  PriorityField: (props) => <PriorityField {...props} ui={priorityUi} />,
  PriorityIndicator: (props) => <PriorityIndicator {...props} ui={priorityUi} />,
  RecordBacklinks, TaskArtifactContent, TaskFieldValue, TaskFiles: LinkedFiles,
} satisfies TaskUi;

export function TasksRoute({ library, ...props }: Omit<ComponentProps<typeof TasksPage>, 'ui' | 'library'> & { library?: LibrarySurface }) {
  return <TasksPage {...props} ui={ui} library={library?.library} />;
}

export function ActionItemsRoute(props: Omit<ComponentProps<typeof ActionItemsPage>, 'ui'>) {
  return <ActionItemsPage {...props} ui={ui} />;
}

export function ActionReview(props: Omit<ComponentProps<typeof MeetingActionReview>, 'ui'>) {
  return <MeetingActionReview {...props} ui={ui} />;
}

function eventLinkUi(bridge: EventLinkDesktopBridge): EventLinksUiBridge {
  return {
    overview: () => bridge.request<EventLinkOverview>({ action: 'overview' }),
    create: (input) => bridge.request({ action: 'create', input }),
    change: (input) => bridge.request({ action: 'change', input }),
    event: (input) => bridge.request<EventLinkDispositionResult>({ action: 'event', input }),
    reveal: bridge.reveal,
  };
}

export function SchedulesRoute(props: Omit<ComponentProps<typeof SchedulesPage>, 'ui'>) {
  const events = readBridge({ win: window })?.eventLinks;
  return <SchedulesPage {...props} ui={ui} eventLinks={events && eventLinkUi(events)} />;
}
