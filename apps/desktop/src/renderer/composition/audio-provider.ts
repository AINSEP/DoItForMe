import type { VoiceInputSource } from '@jini-ai/voice';
import { createPcmVoiceSource } from '@jini-ai/voice/browser';
import type { AudioProvider, AudioVoice } from '../../contracts/audio.ts';
import { SPEECH_BRIDGE } from '../../contracts/speech.ts';

type BrowserAudioProvider = {
  /** Records on this device. The same object each time, so the chat and Voice settings follow one. */
  speech?: () => VoiceInputSource & { prepare?: () => Promise<unknown> };
  voices?: () => AudioVoice[];
  onVoicesChanged?: (listener: () => void) => () => void;
  speak?: (input: { text: string; voice: string; speed: number; signal: AbortSignal }) => Promise<void>;
};

const modules = import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/browser-speech/audio-browser.mjs', {
  eager: true, import: 'audioProvider',
});

type SpeechBridge = Parameters<typeof createPcmVoiceSource>[0];

let device: VoiceInputSource | undefined;
// One object per provider: the Voice settings effects key on it.
const onMac = new WeakMap<BrowserAudioProvider, BrowserAudioProvider>();

/** The Mac app recognizes speech with macOS; web mode and other systems keep the browser's recognizer. */
function onThisDevice(found: BrowserAudioProvider): BrowserAudioProvider {
  const bridge = (globalThis as { [SPEECH_BRIDGE.globalName]?: SpeechBridge })[SPEECH_BRIDGE.globalName];
  if (!bridge) return found;
  // Jini's Mac source has no speech pack to prepare, so the browser one is never made there.
  const source = device ??= createPcmVoiceSource(bridge);
  // Jini counts macOS' "not asked yet" as available, so the mic is offered before the first recording asks.
  const wrapped = onMac.get(found) ?? { ...found, speech: () => source };
  onMac.set(found, wrapped);
  return wrapped;
}

export function browserProvider(provider?: AudioProvider) {
  if (provider?.kind !== 'browser' || !provider.enabled) return;
  const found = modules['../../../../../plugins/agent/' + provider.id + '/audio-browser.mjs'];
  return found && onThisDevice(found);
}
