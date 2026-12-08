import type { RecordingBridge, RecordingFile } from '@difm/contracts/recording';
import type { z } from 'zod';
import { actionProposalKind } from '@difm/contracts';

export * from '@difm/contracts/recording';
export { actionProposalKind };
export type ActionProposalKind = z.infer<typeof actionProposalKind>;

export type RecordingCapture = {
  request: RecordingBridge['request'];
  renderer: RecordingBridge['renderer'];
  onCapture: RecordingBridge['onCapture'];
  onChanged: RecordingBridge['onChanged'];
  onDisconnect?: NonNullable<RecordingBridge['onDisconnect']>;
};

export type MeetingActions = { run: RecordingBridge['request']; capture: RecordingCapture };
export type MeetingReviewDraft = { file: RecordingFile; run: MeetingActions['run']; done: () => void };
