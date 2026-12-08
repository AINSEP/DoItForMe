import type { ComponentType, FormEventHandler, ReactNode } from 'react';
import type { useT } from '@jini-ai/ui';
import type { RecordingBridge, RecordingFile, RecordingStatus } from '@difm/contracts/recording';

export type MeetingActions = { run: RecordingBridge['request']; capture: RecordingBridge };
export type MeetingReviewDraft = { file: RecordingFile; run: MeetingActions['run']; done: () => void };
export type MeetingUi = {
  useT: typeof useT;
  useRecording: (capture: RecordingBridge | undefined) => RecordingStatus;
  notesError: (input: { error: unknown }) => string;
  DialogForm: ComponentType<{ children: ReactNode; actions: ReactNode; onSubmit: FormEventHandler<HTMLFormElement> }>;
  IconButton: ComponentType<{ icon: string; label: string; className: string; disabled?: boolean; onClick: () => void }>;
};
