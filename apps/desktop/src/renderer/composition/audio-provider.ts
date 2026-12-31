import type { PushToTalkCapture, VoiceInputSource } from '@jini-ai/voice';
import { createPcmVoiceSource } from '@jini-ai/voice/browser';
import type { AudioProvider, AudioVoice } from '../../contracts/audio.ts';
import { SPEECH_BRIDGE } from '../../contracts/speech.ts';

type BrowserAudioProvider = {
  isAvailable?: VoiceInputSource['isAvailable'];
  createCapture?: () => PushToTalkCapture;
  prepare?: () => Promise<void>;
  voices?: () => AudioVoice[];
  onVoicesChanged?: (listener: () => void) => () => void;
  speak?: (input: { text: string; voice: string; speed: number; signal: AbortSignal }) => Promise<void>;
};

const modules = import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/browser-speech/audio-browser.mjs', {
  eager: true, import: 'audioProvider',
});

type SpeechBridge = Parameters<typeof createPcmVoiceSource>[0];

/** The Mac app recognizes speech with macOS; web mode and other systems keep the browser's recognizer. */
function onThisDevice(found: BrowserAudioProvider): BrowserAudioProvider {
  const bridge = (globalThis as { [SPEECH_BRIDGE.globalName]?: SpeechBridge })[SPEECH_BRIDGE.globalName];
  if (!bridge) return found;
  const device = createPcmVoiceSource(bridge);
  // Downloading a browser language pack does nothing for the macOS recognizer.
  const { prepare: _browserOnly, ...rest } = found;
  return { ...rest, createCapture: () => device.createCapture(), async isAvailable() {
    const status = await device.isAvailable();
    // macOS asks for permission on the first recording, so the mic has to be offered before it is granted.
    return status.reason === 'speech-recognition-not-authorized:not-determined' ? { available: true } : status;
  } };
}

export function browserProvider(provider?: AudioProvider) {
  if (provider?.kind !== 'browser' || !provider.enabled) return;
  const found = modules['../../../../../plugins/agent/' + provider.id + '/audio-browser.mjs'];
  return found && onThisDevice(found);
}
