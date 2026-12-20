import type { PushToTalkCapture, VoiceInputSource } from '@jini-ai/voice';
import type { AudioBridge, AudioProvider } from '@difm/contracts/audio';
import { reportRendererFailure } from '../failures.js';
import type { Capture, ReadBrowserAudio } from './voice-ports.js';

export type MicrophonePorts = {
  browserProvider: ReadBrowserAudio;
  createServerSource(input: { bridge: AudioBridge; provider: string }): VoiceInputSource;
};

function browserCapture(capture: (input: { signal: AbortSignal }) => Capture): PushToTalkCapture {
  const abort = new AbortController();
  let current: Capture | undefined;
  let durationTimer: ReturnType<typeof setTimeout> | undefined;
  return {
    async start({ onDurationLimit } = {}) {
      current = capture({ signal: abort.signal });
      // The recognition service can fail before the user releases the hold.
      void current.result.catch((error: unknown) => reportRendererFailure(error, 'Could not finish browser microphone capture.'));
      durationTimer = setTimeout(() => onDurationLimit?.(), 60_000);
    },
    async stopAndTranscribe() {
      clearTimeout(durationTimer);
      const start = performance.now();
      current?.stop();
      const text = await current?.result;
      if (text != null && !text.trim()) throw new Error('No speech was detected.');
      return { text: text?.trim() ?? '', elapsedMs: performance.now() - start };
    },
    async cancel() {
      clearTimeout(durationTimer);
      abort.abort();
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
    const capture = ports.browserProvider(provider)?.capture;
    return capture ? {
      async isAvailable() { return { available: true }; },
      createCapture: () => browserCapture(capture),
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
