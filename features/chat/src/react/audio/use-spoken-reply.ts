import { operationError } from '@difm/contracts';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { AudioBridge, AudioProvider, AudioPreferences } from '@difm/contracts/audio';
import type { ReadBrowserAudio } from './voice-ports.js';

type SpeakViaServer = (input: { bridge: AudioBridge; provider: string; text: string; signal: AbortSignal; onBlocked: (resume: () => void) => void }) => Promise<void>;

export type ReplyListener = RefObject<((input: { conversationId?: string; text: string }) => void) | null>;
type Options = { browserProvider: ReadBrowserAudio; speakViaServer: SpeakViaServer;
  bridge?: AudioBridge; provider?: AudioProvider; preferences?: AudioPreferences; listen: ReplyListener;
  conversationId?: string; active: boolean; recording: boolean;
};
type Playback = { phase: 'idle' | 'playing' | 'blocked'; error?: string };
const idle: Playback = { phase: 'idle' };

async function speak({ bridge, provider, preferences, text, signal, onBlocked, browserProvider, speakViaServer }: Pick<Options, 'bridge' | 'provider' | 'preferences' | 'browserProvider' | 'speakViaServer'> & {
  text: string; signal: AbortSignal; onBlocked: (resume: () => void) => void;
}) {
  if (!provider?.enabled || !preferences) return;
  if (provider.kind === 'browser') {
    const play = browserProvider(provider)?.speak;
    if (!play) throw new Error('The browser voice is unavailable.');
    await play({ text, voice: preferences.voice, speed: preferences.speed, signal });
  } else if (bridge) {
    await speakViaServer({ bridge, provider: provider.id, text, signal, onBlocked });
  }
}

function usePlayback(options: Options) {
  const [state, setState] = useState<Playback>(idle);
  const job = useRef<AbortController | null>(null);
  const resume = useRef<(() => void) | null>(null);
  const latest = useRef(options);
  latest.current = options;
  const stop = () => {
    const running = job.current;
    job.current = null;
    resume.current = null;
    running?.abort();
    setState(idle);
  };
  const play = (text: string) => {
    const current = latest.current;
    if (!current.active || current.recording || !current.provider?.enabled) return;
    stop();
    const controller = new AbortController();
    job.current = controller;
    setState({ phase: 'playing' });
    void speak({ ...current, text, signal: controller.signal, onBlocked: (action) => {
      if (job.current !== controller) return;
      resume.current = action;
      setState({ phase: 'blocked' });
    } }).then(() => {
      if (job.current === controller) setState(idle);
    }).catch((error: unknown) => {
      if (job.current === controller) setState({ phase: 'idle', error: operationError({ error, fallback: 'Could not play the reply.' }) });
    }).finally(() => {
      if (job.current === controller) {
        resume.current = null;
        job.current = null;
      }
    });
  };
  const continuePlaying = () => {
    const action = resume.current;
    if (!action) return;
    resume.current = null;
    setState({ phase: 'playing' });
    action();
  };
  const actions = useRef({ stop, play, continuePlaying });
  actions.current = { stop, play, continuePlaying };
  return { state, actions };
}

export function useSpokenReply(options: Options) {
  const { listen, active, provider, preferences, conversationId } = options;
  const { state, actions } = usePlayback(options);
  const [reply, setReply] = useState('');
  useEffect(() => {
    listen.current = (message) => {
      if (message.conversationId !== conversationId || !message.text.trim()) return;
      setReply(message.text);
      if (active && !document.hidden) actions.current.play(message.text);
    };
    return () => { listen.current = null; };
  }, [listen, active, conversationId, actions]);
  useEffect(() => {
    const stop = () => actions.current.stop();
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('visibilitychange', visibility); stop(); };
  }, [active, provider?.id, provider?.enabled, provider?.credentialId, preferences?.voice, preferences?.speed, actions]);
  return { ...state, reply, stop: actions.current.stop,
    play: () => state.phase === 'blocked' ? actions.current.continuePlaying() : actions.current.play(reply) };
}
