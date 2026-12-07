import type { Delivery, VoiceReference } from '../core/messaging/ports.js';
import type { ChatFailureReporter } from '@difm/contracts';
import type { IncomingText } from '../core/index.ts';

const voiceFailure = 'Could not process a voice note. Check the voice provider, vault key and clip size, then resend it.';

export type NoteAudio = { mime: string; base64: string };
export type VoiceAudio<Audio extends NoteAudio> = {
  noteProvider: () => string | null;
  transcribeNote: (input: { provider: string; audio: Audio; signal: AbortSignal }) => Promise<string>;
};

export function bindMessagingVoice<Audio extends NoteAudio>({ audio, loadAudio, receive, enabled, report }: {
  audio: VoiceAudio<Audio>;
  loadAudio: (input: { mediaId: string; credential: string; signal: AbortSignal }) => Promise<Audio>;
  report?: ChatFailureReporter;
  receive: (input: Omit<IncomingText, 'channel'>) => Promise<void>;
  enabled: () => boolean;
}) {
  let tail = Promise.resolve();
  let pending = 0;
  let problem: string | null = null;
  const clear = () => { problem = null; };
  function enqueue({ voice, credential, signal }: { voice: VoiceReference; credential: string; signal: AbortSignal }) {
    const provider = audio.noteProvider();
    if (!provider || signal.aborted) return;
    if (pending >= 4) {
      problem = 'Too many voice notes are waiting. Resend this note after the queue clears.';
      return;
    }
    pending += 1;
    tail = tail.then(async () => {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(45_000)]);
      deadline.throwIfAborted();
      if (!enabled() || audio.noteProvider() !== provider) return;
      const clip = await loadAudio({ mediaId: voice.id, credential, signal: deadline });
      deadline.throwIfAborted();
      if (!enabled()) return;
      const text = await audio.transcribeNote({ provider, audio: clip, signal: deadline });
      deadline.throwIfAborted();
      if (!enabled()) return;
      clear();
      await receive({ text, signal, voice: true });
    }).catch((error: unknown) => {
      if (signal.aborted || !enabled()) return;
      report?.({ operation: 'messaging.voice', error });
      problem = voiceFailure;
    }).finally(() => { pending -= 1; });
  }
  return { enqueue, clear, problem: () => problem, drain: () => tail };
}
