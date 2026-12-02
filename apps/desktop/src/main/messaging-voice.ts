import type { Delivery, VoiceReference } from '@difm/messaging';
import type { wireAudio } from './audio.ts';
import type { bindPluginChannel } from './messaging-channel-mcp.ts';

export type IncomingText = {
  channel: string; text: string; signal: AbortSignal; voice?: boolean; reply?: (text: string) => Promise<Delivery>;
};

export function bindMessagingVoice({ audio, loadAudio, receive, enabled }: {
  audio: Pick<ReturnType<typeof wireAudio>, 'noteProvider' | 'transcribeNote'>;
  loadAudio: ReturnType<typeof bindPluginChannel>['loadAudio'];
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
    }).catch(() => {
      if (!signal.aborted && enabled()) problem = 'Could not process a voice note. Check the voice provider, vault key and clip size, then resend it.';
    }).finally(() => { pending -= 1; });
  }
  return { enqueue, clear, problem: () => problem, drain: () => tail };
}
