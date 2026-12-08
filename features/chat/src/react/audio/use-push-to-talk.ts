import { recordFailureCopy } from '../failures.js';
import { useEffect, useRef, useState } from 'react';
import type { AudioBridge, AudioProvider } from '@difm/contracts/audio';
import type { Capture, ReadBrowserAudio } from './voice-ports.js';

type CaptureAudio = (input: { signal: AbortSignal; bridge: AudioBridge; provider: string }) => Capture;

const maxDuration = 60_000;
export const pushToTalkShortcut = 'Alt+Shift+V';
type Trigger = 'shortcut' | 'pointer' | 'button-key';
type Session = { trigger: Trigger; capture: Capture; abort: AbortController; timer: number; releaseTimer?: number; released: boolean };
type Props = { browserProvider: ReadBrowserAudio; captureAudio: CaptureAudio; bridge?: AudioBridge; provider?: AudioProvider; active: boolean; insert: (text: string) => void; beforeCapture: () => void };

function startCapture({ bridge, provider, signal, browserProvider, captureAudio }: Pick<Props, 'bridge' | 'provider' | 'browserProvider' | 'captureAudio'> & { signal: AbortSignal }) {
  if (!provider) throw new Error('Choose a microphone provider in Voice settings.');
  if (!provider.enabled) throw new Error('Enable the selected microphone plugin in Agent Plugins.');
  if (provider.kind === 'browser') {
    const capture = browserProvider(provider)?.capture;
    if (!capture) throw new Error('The browser microphone provider is unavailable.');
    return capture({ signal });
  }
  if (!bridge) throw new Error('The microphone provider is unavailable.');
  if (provider.credentialLabel && !provider.credentialId) throw new Error('Select a saved vault secret in Voice settings.');
  return captureAudio({ signal, bridge, provider: provider.id });
}

function describe(error: unknown, fallback: string) {
  return (error instanceof Error ? error.message : fallback).replace(/^.*?Error: /u, '');
}

type State = { phase: 'idle' | 'recording' | 'working'; error?: string };
const idle: State = { phase: 'idle' };
function clearTimers(current: Session) {
  window.clearTimeout(current.timer);
  window.clearTimeout(current.releaseTimer);
}

async function finishCapture({ recording, session, latest, setState }: {
  recording: Session; session: { current: Session | undefined }; latest: { current: Props }; setState: (state: State) => void;
}) {
  try {
    const transcript = await recording.capture.result;
    if (session.current !== recording || !latest.current.active) return;
    if (transcript === null) { setState(idle); return; }
    const result = transcript.trim();
    if (!result) throw new Error('No speech was detected.');
    latest.current.insert(result);
    setState(idle);
  } catch (error) {
    if (session.current === recording) setState({ phase: 'idle', error: describe(error, 'Could not transcribe the recording.') });
  } finally {
    clearTimers(recording);
    if (session.current === recording) session.current = undefined;
  }
}

function isShortcut(event: KeyboardEvent) {
  return event.code === 'KeyV' && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey;
}

function useCapture(props: Props) {
  const [state, setState] = useState<State>(idle);
  const session = useRef<Session | undefined>(undefined);
  const latest = useRef(props);
  latest.current = props;
  const cancel = (error?: string) => {
    const current = session.current;
    if (!current) return;
    session.current = undefined;
    clearTimers(current);
    current.abort.abort();
    setState({ phase: 'idle', error });
  };
  const stop = (trigger: Trigger) => {
    const current = session.current;
    if (current?.trigger !== trigger || current.released) return;
    current.released = true;
    window.clearTimeout(current.timer);
    current.releaseTimer = window.setTimeout(() => cancel('Could not finish the recording. Try again.'), 35_000);
    setState({ phase: 'working' });
    try { current.capture.stop(); }
    catch (error) { cancel(recordFailureCopy(error, 'Could not finish the recording.')); }
  };
  const start = (trigger: Trigger) => {
    const current = latest.current;
    if (session.current || !current.active) return;
    const abort = new AbortController();
    try {
      const capture = startCapture({ ...current, signal: abort.signal });
      const recording = { trigger, capture, abort, timer: window.setTimeout(() => stop(trigger), maxDuration), released: false };
      session.current = recording;
      current.beforeCapture();
      setState({ phase: 'recording' });
      void finishCapture({ recording, session, latest, setState });
    } catch (error) {
      setState({ phase: 'idle', error: describe(error, 'Could not start the microphone.') });
    }
  };
  const controls = useRef({ start, stop, cancel, session });
  controls.current = { start, stop, cancel, session };
  return { state, controls };
}

export function usePushToTalk(props: Props) {
  const { state, controls } = useCapture(props);
  const { active, provider } = props;
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && controls.current.session.current) {
        event.preventDefault();
        controls.current.cancel();
        return;
      }
      if (event.defaultPrevented || !isShortcut(event) || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      event.preventDefault();
      if (!event.repeat) controls.current.start('shortcut');
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === 'KeyV' || event.key === 'Alt' || event.key === 'Shift') controls.current.stop('shortcut');
    };
    const blur = () => controls.current.cancel();
    const visibility = () => { if (document.hidden) blur(); };
    if (active) {
      window.addEventListener('keydown', down, true);
      window.addEventListener('keyup', up);
      window.addEventListener('blur', blur);
      document.addEventListener('visibilitychange', visibility);
    }
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
      blur();
    };
  }, [active, controls, provider?.id, provider?.enabled, provider?.credentialId]);
  return { ...state, start: controls.current.start, stop: controls.current.stop, cancel: controls.current.cancel };
}
