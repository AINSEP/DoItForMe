import type { PushToTalkCapture, VoiceInputSource } from '@jini-ai/voice';
import { createPcmVoiceSource } from '@jini-ai/voice/browser';
import type { AudioProvider, AudioVoice } from '../../contracts/audio.ts';
import { SPEECH_BRIDGE } from '../../contracts/speech.ts';

type BrowserAudioProvider = {
  sendsToBrowserService?: boolean;
  notOffered?: boolean;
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
const serviceModules = import.meta.glob<BrowserAudioProvider>('../../../../../plugins/agent/web-speech/audio-browser.mjs', {
  eager: true, import: 'audioProvider',
});

type SpeechBridge = Parameters<typeof createPcmVoiceSource>[0];

/** The Mac app recognizes speech with macOS; web mode and other systems keep the browser's recognizer. */
function onThisDevice(found: BrowserAudioProvider): BrowserAudioProvider {
  const bridge = (globalThis as { [SPEECH_BRIDGE.globalName]?: SpeechBridge })[SPEECH_BRIDGE.globalName];
  if (!bridge) return found;
  // Web Speech does not work in the Mac app's window, so a choice that relies on it is not offered there.
  if (found.sendsToBrowserService) return { notOffered: true };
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
  const path = '../../../../../plugins/agent/' + provider.id + '/audio-browser.mjs';
  const found = modules[path] ?? serviceModules[path];
  return found && onThisDevice(found);
}
