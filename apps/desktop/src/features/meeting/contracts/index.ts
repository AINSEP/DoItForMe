import { z } from 'zod';
import { audioMime } from '../../../contracts/audio.ts';
import { chatFileReference } from '../../../contracts/chat-files.ts';
import { pluginId } from '../../../contracts/plugins.ts';

export const recordingChannels = {
  request: 'difm:recording:request', renderer: 'difm:recording:renderer',
  capture: 'difm:recording:capture', changed: 'difm:recording:changed',
} as const;

export { recordingSource } from '@difm/contracts';
export const maxRecordingMs = 30 * 60_000;
export const maxRecordingBytes = 5 * 1024 * 1024;
const recordingId = z.strictObject({ id: z.uuid() });
export const recordingTarget = recordingId;
const started = recordingId.extend({ startedAt: z.number() });
export const recordingReference = z.strictObject({ reference: z.string().regex(chatFileReference) });
export const recordingFile = z.strictObject({ reference: z.string(), name: z.string(), path: z.string() });
export const recordingStatus = z.discriminatedUnion('phase', [
  z.strictObject({ phase: z.literal('idle') }),
  recordingId.extend({ phase: z.literal('starting') }),
  started.extend({ phase: z.literal('recording') }),
  started.extend({ phase: z.literal('saving') }),
  started.extend({ phase: z.literal('saved'), file: recordingFile }),
  z.strictObject({ phase: z.literal('failed'), error: z.string() }),
]);
export type RecordingStatus = z.infer<typeof recordingStatus>;

export const recordingRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start') }),
  recordingId.extend({ action: z.literal('stop') }),
  z.strictObject({ action: z.literal('status') }),
  recordingId.extend({ action: z.literal('discard') }),
  z.strictObject({ action: z.literal('providers') }),
  recordingId.extend({ action: z.literal('transcribe'), provider: pluginId }),
  recordingReference.extend({ action: z.literal('open') }),
  recordingReference.extend({ action: z.literal('review'), conversationId: z.string().regex(/^[\w-]{1,80}$/u) }),
]);
type Request = z.infer<typeof recordingRequest>;

const maxEncoded = Math.ceil(maxRecordingBytes / 3) * 4;
const clip = z.strictObject({
  mime: audioMime,
  base64: z.string().min(4).max(maxEncoded).regex(/^[A-Za-z0-9+/]+={0,2}$/u),
});
const errors = z.enum(['permission', 'capture', 'empty']);
export const recordingRendererRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('attach'), clientId: z.uuid() }),
  recordingId.extend({ action: z.literal('started') }),
  recordingId.extend({ action: z.literal('finished'), audio: clip }),
  recordingId.extend({ action: z.literal('failed'), reason: errors }),
]);
type RendererRequest = z.infer<typeof recordingRendererRequest>;

export type CaptureInstruction = { action: 'start' | 'stop' | 'discard'; id: string };
export type RecordingFile = z.infer<typeof recordingFile>;
export type TranscriptionProvider = { id: string; name: string; connected: boolean; maxBytes: number; origin: string };
export type RecordingTranscript = { status: 'no-speech' } | ({ status: 'saved' } & RecordingFile);

type RecordingResponse = {
  start: RecordingStatus;
  stop: RecordingStatus;
  status: RecordingStatus;
  discard: RecordingStatus;
  providers: TranscriptionProvider[];
  transcribe: RecordingTranscript;
  open: RecordingFile;
  review: RecordingFile;
};

export interface RecordingBridge {
  request<R extends Request>(input: R): Promise<RecordingResponse[R['action']]>;
  renderer(input: RendererRequest): Promise<void>;
  onCapture(listener: (instruction: CaptureInstruction) => void): () => void;
  onChanged(listener: () => void): () => void;
  onDisconnect?(listener: () => void): () => void;
}

import { actionProposalKind } from '@difm/contracts';
export { actionProposalKind };
export type ActionProposalKind = z.infer<typeof actionProposalKind>;

export type MeetingReviewDraft = { file: RecordingFile; bridge: RecordingBridge; done: () => void };
