import { useEffect, useSyncExternalStore } from 'react';
import type { PushToTalkCapture } from '@jini-ai/voice';
import { describeFailure } from '../failures.js';

export const gettingReady = 'Getting voice ready…';
export const NOT_READY = 'voice-not-ready';

export type VoiceReadiness = {
  phase: 'waiting' | 'preparing' | 'ready' | 'failed';
  reason?: string;
  /** Someone held the mic before speech was ready, so the chat says what is happening. */
  asked?: boolean;
};
type Prepare = () => Promise<void>;

/** The browser only starts a speech pack download from a click or key press; until then this waits. */
function failure(error: unknown): VoiceReadiness {
  if (error instanceof Error && error.name === 'NotAllowedError') return { phase: 'waiting' };
  return { phase: 'failed', reason: describeFailure(error, 'Could not prepare on-device speech.') };
}

function createReadiness(prepare: Prepare) {
  let state: VoiceReadiness = { phase: 'waiting' };
  let pending: Promise<VoiceReadiness> | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: Partial<VoiceReadiness> & Pick<VoiceReadiness, 'phase'>) => {
    state = { asked: state.asked, ...next };
    for (const listener of listeners) listener();
    return state;
  };
  const run = () => {
    publish({ phase: 'preparing' });
    return prepare().then(() => publish({ phase: 'ready' }), (error: unknown) => publish(failure(error)));
  };
  return {
    get: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    ask: (asked: boolean) => { if (Boolean(state.asked) !== asked) publish({ ...state, asked }); },
    /** Joins the running attempt. A failure, or a wait for a gesture, is tried again by the next call. */
    request(): Promise<VoiceReadiness> {
      if (state.phase === 'ready') return Promise.resolve(state);
      return pending ??= run().finally(() => { pending = undefined; });
    },
  };
}

export type Readiness = ReturnType<typeof createReadiness>;

const shared = new WeakMap<Prepare, Readiness>();

/** One readiness per provider, so the chat and Voice settings show the same download. */
export function readinessFor(prepare: Prepare): Readiness {
  const found = shared.get(prepare) ?? createReadiness(prepare);
  shared.set(prepare, found);
  return found;
}

/** Tries at once, then on each click or key press while the browser is still waiting for one. */
export function prepareWhenAllowed(readiness: Readiness, target: EventTarget) {
  const gestures = ['pointerdown', 'pointerup', 'keydown'];
  const attempt = () => { if (readiness.get().phase === 'waiting') void readiness.request(); };
  attempt();
  for (const gesture of gestures) target.addEventListener(gesture, attempt, true);
  return () => { for (const gesture of gestures) target.removeEventListener(gesture, attempt, true); };
}

/** A hold that starts before speech is ready waits for it, then records if it is still held. */
export function whenReady(capture: PushToTalkCapture, readiness: Readiness): PushToTalkCapture {
  let cancelled = false;
  const start: PushToTalkCapture['start'] = async (options) => {
    cancelled = false;
    readiness.ask(true);
    let state = await readiness.request();
    // The first try may have run without a gesture. This hold is one.
    if (state.phase === 'waiting') state = await readiness.request();
    if (state.phase !== 'ready') throw new Error(state.reason ?? 'Could not prepare on-device speech.', { cause: NOT_READY });
    // Released while it was getting ready: the line stays, to say it can be held now.
    if (cancelled) return;
    readiness.ask(false);
    await capture.start(options);
  };
  return {
    ...capture,
    start(options) {
      if (readiness.get().phase !== 'ready') return start(options);
      readiness.ask(false);
      return capture.start(options);
    },
    cancel() {
      cancelled = true;
      return capture.cancel();
    },
  };
}

const never = () => () => {};
const none = () => undefined;

export function useVoiceReadiness(prepare?: Prepare) {
  const readiness = prepare && readinessFor(prepare);
  const state = useSyncExternalStore(readiness?.subscribe ?? never, readiness?.get ?? none, readiness?.get ?? none);
  useEffect(() => { if (readiness) return prepareWhenAllowed(readiness, window); }, [readiness]);
  return { readiness, state };
}
