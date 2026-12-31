import { useSyncExternalStore } from 'react';
import type { useT } from '@jini-ai/ui';
import type { VoiceReadinessSource } from '@jini-ai/voice';
import { reportRendererFailure } from '../failures.js';

const never = () => () => {};
const none = () => undefined;

/** Follows Jini's readiness for hosts that show more than its mic button does. */
export function useSpeechReadiness(source?: VoiceReadinessSource) {
  const state = source?.getState ?? none;
  return useSyncExternalStore(source?.subscribe ?? never, state, state);
}

/** Jini tries the install once, on the first click or key press. After a failure only this retries it. */
export function SpeechPackFailure({ speech, ui }: { speech?: { prepare?: () => Promise<unknown> }; ui: { useT: typeof useT } }) {
  const t = ui.useT();
  const retry = () => void speech?.prepare?.().catch((error: unknown) => reportRendererFailure(error, 'prepare speech'));
  return <div>
    <p role="alert">{t('The browser could not download its speech pack. Check your internet connection and try again.')}</p>
    <button type="button" className="difm-button" onClick={retry}>{t('Try again')}</button>
  </div>;
}
