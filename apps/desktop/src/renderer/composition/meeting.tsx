import type { ComponentType, ReactNode } from 'react';
import type { ComposerDiscoveryGroup } from '@jini-ai/chat/react';
import { useT } from '@jini-ai/ui';
import type { RecordingBridge, RecordingFile } from '@difm/contracts/recording';
import type { CommandUiState } from '../../contracts/commands.ts';
import { bindMeetingActions } from '../bridge.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { DialogForm } from '../shared/WorkspaceDialog.tsx';
import { notesError } from '../shared/notes.ts';
import { useRecording } from './meeting-capture.ts';

export type MeetingComposer = {
  group: ComposerDiscoveryGroup;
  select: (id: string) => boolean;
  indicator: ReactNode;
  message: ReactNode;
};

export type MeetingReviewDraft = {
  file: RecordingFile; run: RecordingBridge['request']; done: () => void;
};
type MeetingControls = { composer?: MeetingComposer; review?: MeetingReviewDraft; dialogs?: ReactNode };
type Review = {
  review?: MeetingReviewDraft; conversationId?: string; ready: boolean;
  composer: { current: { insertText: (text: string) => void } | null };
};
type Approval = {
  proposal: CommandUiState['approvals'][number]; error: string; pending: boolean; answer: (approved: boolean) => Promise<void>;
};

const ui = { useT, IconButton, DialogForm, notesError, useRecording };
type MeetingModule = {
  useMeetingControls: (actions: ReturnType<typeof bindMeetingActions>, chatPage: boolean, showDock: (open: boolean) => void, ports: typeof ui) => MeetingControls;
  useMeetingReviewDraft: (input: Review & { ui: typeof ui }) => string | null;
  isMeetingApproval: (command: string) => boolean;
  MeetingApproval: ComponentType<Approval & { ui: typeof ui }>;
};

const entries = import.meta.glob<MeetingModule>('../../../../../plugins/agent/meetings/src/react/index.ts', { eager: true });
const meeting = Object.values(entries)[0];

// A build fixes these hook implementations for the life of the renderer.
const emptyControls = (): MeetingControls => ({});
const noDraft = () => null;
const useControls = meeting?.useMeetingControls ?? emptyControls;
const useDraft = meeting?.useMeetingReviewDraft ?? noDraft;

export const isMeetingApproval = meeting?.isMeetingApproval ?? (() => false);

export function useMeetingControls(bridge: RecordingBridge | undefined, chatPage: boolean, showDock: (open: boolean) => void) {
  return useControls(bindMeetingActions(bridge), chatPage, showDock, ui);
}

export function useMeetingReviewDraft(review: Review) {
  return useDraft({ ...review, ui });
}

export function MeetingApproval(props: Approval) {
  const ApprovalView = meeting?.MeetingApproval;
  return ApprovalView ? <ApprovalView {...props} ui={ui} /> : null;
}
