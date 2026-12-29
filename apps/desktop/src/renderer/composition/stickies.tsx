import { openRoute } from '@difm/contracts/route-location';
import { useT } from '@jini-ai/ui';
import { StickiesBoard, StickySearch, StickyWindow } from '@difm/notes-office/react';
import type { ComponentProps, ComponentPropsWithRef } from 'react';
import { invoke, readBridge } from '../bridge.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { EmptyState } from '../shared/PageLayout.tsx';
import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
import { useNotesRead } from '../shared/notes.ts';
import { useTaskAction } from '../shared/task-query.ts';
import { taskError } from '../shared/operation-error.ts';
import { stickyDraftControl } from '../page-publication.ts';

// Jini's screens name their buttons with their own classes; the app's button styles go by these.
function StickyButton({ className, label, icon, ...props }: ComponentPropsWithRef<typeof IconButton>) {
  return <IconButton {...props} icon={icon} label={label} className={className?.replace(/jini-office-(?=button|icon-button)/gu, 'difm-')} />;
}

const editorUi = { useT, useNotesRead, IconButton: StickyButton, describeFailure: (error: unknown) => taskError({ error }) };
const boardUi = { ...editorUi, invoke, EmptyState, WorkspaceConfirmation, useTaskAction,
  draftControl: stickyDraftControl, navigate: (hash: string) => { openRoute(hash); } };
const events = () => readBridge({ win: window })?.notes;

export function StickiesRoute({ focusId }: { focusId?: string }) {
  return <StickiesBoard focusId={focusId} ui={{ ...boardUi, events: events() }} />;
}

export function StickySearchResults(props: Pick<ComponentProps<typeof StickySearch>, 'query' | 'children'>) {
  return <StickySearch {...props} ui={{ useT, useNotesRead, invoke, events: events() }} />;
}

export function StickyWindowRoute({ bridge }: Pick<ComponentProps<typeof StickyWindow>, 'bridge'>) {
  return <StickyWindow bridge={bridge} ui={editorUi} />;
}
