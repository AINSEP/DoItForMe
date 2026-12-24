import { revisionBinding, CommandRefusal } from '@difm/commands';
import { defineCommand, type Caller } from '@difm/commands';
import { libraryReference, pluginId, transcriptSource, type LibraryItem } from '@difm/contracts';
import { z } from 'zod';
import type { Library, LibraryFileStore } from '../core/index.js';
import { libraryToolFileReference } from './library.js';

const transcriptionInput = libraryToolFileReference.extend({ provider: pluginId });
const segment = z.strictObject({ startMs: z.number().int().nonnegative().max(172_800_000),
  endMs: z.number().int().positive().max(172_800_000), text: z.string().trim().min(1).max(4_000) });
const transcript = z.strictObject({ segments: z.array(segment).max(10_000) });
export type TranscriptionInput = z.infer<typeof transcriptionInput>;

type Provider = { id: string; name: string; maxBytes: number; origin: string; credentialTarget: string; connected: boolean };
type Request = {
  item: LibraryItem; chatId?: string; revision: string; plugin: { name: string }; provider: { origin: string };
  upload: (input: { signal: AbortSignal; validate: () => void }) => Promise<unknown>;
};
type Ports<C extends Caller> = {
  library: Library; files: Pick<LibraryFileStore, 'stageBytes'>;
  maxDocumentText: number; providers: () => Provider[];
  /** The language chosen in the app, for numbers the person reads on the approval card. */
  locale: () => string;
  request: (data: TranscriptionInput, caller: C) => Request;
};

function timestamp(ms: number) {
  const hours = String(Math.floor(ms / 3_600_000)).padStart(2, '0');
  const rest = new Date(ms % 3_600_000).toISOString().slice(14, 23);
  return `${hours}:${rest}`;
}

function toVtt(value: unknown, maxDocumentText: number) {
  const parsed = transcript.safeParse(value);
  if (!parsed.success) throw new Error('The speech-to-text provider returned an invalid or oversized transcript.');
  if (!parsed.data.segments.length) return '';
  const cues = parsed.data.segments.toSorted((a, b) => a.startMs - b.startMs).map(({ startMs, endMs, text }) => {
    if (endMs <= startMs) throw new Error('The speech-to-text provider returned invalid timestamps.');
    const payload = text.replace(/\s+/gu, ' ').replace(/\u0000/gu, '').trim();
    if (!payload) throw new Error('The speech-to-text provider returned an empty cue.');
    return `${timestamp(startMs)} --> ${timestamp(endMs)}\n${payload.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}`;
  });
  const vtt = `WEBVTT\n\n${cues.join('\n\n')}\n`;
  if (vtt.length > maxDocumentText) throw new CommandRefusal('INPUT', 'The transcript is too long. Use a shorter recording.');
  return vtt;
}

const providerInfo = z.strictObject({
  id: pluginId, name: z.string(), maxBytes: z.number(), origin: z.string(),
  credentialTarget: z.string(), connected: z.boolean(),
});
const transcriptionReply = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('no-speech') }),
  z.strictObject({ status: z.literal('saved'), reference: z.string(), name: z.string(), path: z.string() }),
]);

export function transcriptionCommands<C extends Caller>(ports: Ports<C>) {
  const command = defineCommand<C>();
  return [command({ id: 'library.transcriptionProviders', description: 'List enabled speech-to-text plugins with their upload byte limits, origins, and credential connection status.\nUse when: checking which speech-to-text providers are available and connected before calling library.transcribe.\nDon\'t use when: actually uploading a recording for transcription (use library.transcribe) or checking interactive microphone voice settings (use audio.read).\nArguments: takes an empty object `{}`.\nReturns: array of `{ id, name, maxBytes, origin, credentialTarget, connected }` objects.\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') if unexpected arguments are passed.\nKeywords: transcription providers, speech to text plugins, audio transcription options. Example requests: "which transcription services do I have connected?"; "check my speech-to-text plugin limits".',
    input: z.strictObject({}), output: z.array(providerInfo), risk: 'read', apply: ports.providers }),
  command({ id: 'library.transcribe',
    approvalCopy: { title: 'Transcribe this recording?', summary: 'Uploads the recording to the speech-to-text provider and saves the transcript in Library.', actionVerb: 'Transcribe' },
    description: 'Upload a Library audio/video recording to an enabled speech-to-text provider and save a time-coded WebVTT transcript in Library.\nUse when: transcribing a Library recording (`LIB:<uuid>`) using a connected provider ID from library.transcriptionProviders.\nDon\'t use when: listing available providers (use library.transcriptionProviders), transcribing live chat microphone audio (use audio.transcribe), or running OCR on a PDF/photo (use file.ocr).\nArguments: `reference` (`LIB:<uuid>` of the recording) and `provider` (plugin ID from library.transcriptionProviders).\nReturns: `{ status: "saved", reference, name, path }` with the new `.vtt` Library reference and route, or `{ status: "no-speech" }` if no speech was detected.\nSide effects: uploads recording bytes to the provider\'s external origin after owner approval (external risk, requiresRendererApproval) and saves a new `<name> (transcript).vtt` item in Library linked to this chat; original recording is unchanged.\nFails when: CommandRefusal(\'INPUT\') if a transcription for this recording is already in flight in this chat, the recording/provider/credential changed, or the transcript exceeds maxDocumentText; Error if the provider returns invalid timestamps/empty cues; CommandApprovalError if declined/cancelled; CommandRefusal(\'CHANGED\') if binding changed; CommandRefusal(\'BUSY\') during undo.\nKeywords: transcribe recording, audio to vtt transcript, speech to text file. Example requests: "transcribe this meeting recording into a VTT file"; "upload my audio file to Whisper and save the transcript".',
    input: transcriptionInput, output: transcriptionReply, risk: 'external', requiresRendererApproval: true,
    approvalBinding: revisionBinding('1', 'library.transcribe', transcriptionInput, (data, caller) => ports.request(data, caller).revision),
    approval: (data, caller) => {
      const { item, plugin, provider } = ports.request(data, caller);
      return { title: 'Upload recording for transcription?', confirmLabel: 'Upload recording',
        detail: `${item.name} · ${item.size.toLocaleString(ports.locale())} B\n${plugin.name} · ${provider.origin}` };
    },
    approvalDetails: (data, caller) => {
      const { item, plugin, provider } = ports.request(data, caller);
      return { file: item.name, reference: data.reference, provider: plugin.name, destination: provider.origin, bytes: item.size };
    },
    apply: bindTranscription(ports),
  })];
}

function bindTranscription<C extends Caller>(ports: Ports<C>) {
  const { library, files } = ports;
  const inFlight = new Set<string>();
  return async (data: TranscriptionInput, caller: C) => {
    const signal = caller.signal ?? new AbortController().signal;
    const { item, chatId, revision } = ports.request(data, caller);
    const key = JSON.stringify([chatId, data.reference]);
    if (inFlight.has(key)) throw new CommandRefusal('INPUT', 'A request for this recording is already in progress in this chat.');
    const validate = () => {
      signal.throwIfAborted();
      if (ports.request(data, caller).revision !== revision) {
        throw new CommandRefusal('INPUT', 'The recording, provider or its credential changed. Start a new request.');
      }
    };
    inFlight.add(key);
    try {
      const result = await ports.request(data, caller).upload({ signal, validate });
      validate();
      const vtt = toVtt(result, ports.maxDocumentText);
      if (!vtt) return { status: 'no-speech' } as const;
      const name = item.name.replace(/\.[^.]+$/u, '').slice(0, 215) || item.name.slice(0, 215);
      const saved = await library.save({ name: `${name} (transcript).vtt`, source: transcriptSource,
        ...(chatId ? { link: { kind: 'chat', targetId: chatId } } : {}),
        stage: ({ name }) => files.stageBytes({ name, bytes: Buffer.from(vtt) }), validate });
      return { status: 'saved', reference: libraryReference(saved), name: saved.name, path: `#/library/${saved.id}` } as const;
    } finally {
      inFlight.delete(key);
    }
  };
}
