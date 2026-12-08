import type { AudioProvider, AudioVoice } from '../../contracts/audio.ts';

export type Capture = { result: Promise<string | null>; stop: () => void };
type BrowserAudioProvider = {
  capture?: (input: { signal: AbortSignal }) => Capture;
  prepare?: () => Promise<void>;
  voices?: () => AudioVoice[];
  onVoicesChanged?: (listener: () => void) => () => void;
  speak?: (input: { text: string; voice: string; speed: number; signal: AbortSignal }) => Promise<void>;
};

const modules = import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/browser-speech/audio-browser.mjs', {
  eager: true, import: 'audioProvider',
});

export function browserProvider(provider?: AudioProvider) {
  if (provider?.kind !== 'browser' || !provider.enabled) return;
  return modules['../../../../../plugins/agent/' + provider.id + '/audio-browser.mjs'];
}
