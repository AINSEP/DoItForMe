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
  return [command({ id: 'library.transcriptionProviders', description: 'List enabled speech-to-text plugins, their upload limits and connection status.',
    input: z.strictObject({}), output: z.array(providerInfo), risk: 'read', apply: ports.providers }),
  command({ id: 'library.transcribe',
    description: 'Send the selected Library recording to a speech-to-text provider and save a time-coded transcript.',
    input: transcriptionInput, output: transcriptionReply, risk: 'external', requiresRendererApproval: true,
    approvalBinding: revisionBinding('1', 'library.transcribe', transcriptionInput, (data, caller) => ports.request(data, caller).revision),
    approval: (data, caller) => {
      const { item, plugin, provider } = ports.request(data, caller);
      return { title: 'Upload recording for transcription?', confirmLabel: 'Upload recording',
        detail: `${item.name} · ${item.size.toLocaleString()} B\n${plugin.name} · ${provider.origin}` };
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
