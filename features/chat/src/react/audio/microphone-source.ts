import type { PushToTalkCapture, VoiceInputSource } from '@jini-ai/voice';
import type { AudioBridge, AudioProvider } from '@difm/contracts/audio';
import type { ReadBrowserAudio } from './voice-ports.js';

export type MicrophonePorts = {
  browserProvider: ReadBrowserAudio;
  createServerSource(input: { bridge: AudioBridge; provider: string }): VoiceInputSource;
};

function browserCapture(capture: PushToTalkCapture): PushToTalkCapture {
  // The recognition service can fail before the user releases the hold. Jini keeps that failure and raises it on release.
  return {
    ...capture,
    async stopAndTranscribe() {
      const transcript = await capture.stopAndTranscribe();
      // Recognition reports silence as an empty transcript, which the composer would drop without a word.
      if (!transcript.text.trim()) throw new Error('No speech was detected.');
      return transcript;
    },
  };
}

function unavailable(reason: string): VoiceInputSource {
  return {
    async isAvailable() { return { available: false, reason }; },
    createCapture() { throw new Error(reason); },
  };
}

export function selectMicrophoneSource({ provider, bridge, ports }: {
  provider?: AudioProvider; bridge?: AudioBridge; ports: MicrophonePorts;
}): VoiceInputSource {
  if (!provider) return unavailable('Choose a microphone provider in Voice settings.');
  if (!provider.enabled) return unavailable('Enable the selected microphone plugin in Agent Plugins.');
  if (provider.kind === 'browser') {
    const browser = ports.browserProvider(provider);
    const createCapture = browser?.createCapture;
    return createCapture ? {
      async isAvailable() { return browser.isAvailable?.() ?? { available: true }; },
      createCapture: () => browserCapture(createCapture()),
    } : unavailable('The browser microphone provider is unavailable.');
  }
  if (!bridge) return unavailable('The microphone provider is unavailable.');
  if (provider.credentialLabel && !provider.credentialId) return unavailable('Select a saved vault secret in Voice settings.');
  return ports.createServerSource({ bridge, provider: provider.id });
}

export function stopPlaybackOnCapture(source: VoiceInputSource, stopPlayback: () => void): VoiceInputSource {
  return {
    isAvailable: () => source.isAvailable(),
    createCapture() {
      const capture = source.createCapture();
      return {
        ...capture,
        start(options) {
          const started = capture.start(options);
          stopPlayback();
          return started;
        },
      };
    },
  };
}
