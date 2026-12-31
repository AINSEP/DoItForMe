import type { PushToTalkCapture, VoiceInputSource } from '@jini-ai/voice';
import type { AudioBridge, AudioProvider } from '@difm/contracts/audio';
import type { ReadBrowserAudio } from './voice-ports.js';

export type MicrophonePorts = {
  browserProvider: ReadBrowserAudio;
  createServerSource(input: { bridge: AudioBridge; provider: string }): VoiceInputSource;
};

/** Receives a clearer reason than Jini's for the latest hold, or undefined when Jini's own will do. */
export type ReportFailure = (reason: string | undefined) => void;

// Jini words each Web Speech failure by its code, so only silence needs our own sentence.
function browserCapture(capture: PushToTalkCapture, report: ReportFailure): PushToTalkCapture {
  return {
    ...capture,
    start(options) {
      report(undefined);
      return capture.start(options);
    },
    async stopAndTranscribe() {
      // Jini keeps a failure that arrives mid-hold and raises it here.
      const transcript = await capture.stopAndTranscribe();
      // Recognition reports silence as an empty transcript, which the composer would drop without a word.
      if (!transcript.text.trim()) {
        // Jini words any other error as a failed transcription, so say what happened ourselves.
        report('No speech was detected.');
        throw new Error('No speech was detected.');
      }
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

function onDeviceSource(browser: ReturnType<ReadBrowserAudio>, report: ReportFailure): VoiceInputSource {
  // A speech pack that could not be had reaches the mic button as Jini's own unavailability reason.
  const speech = browser?.speech?.();
  if (!speech) return unavailable('The browser microphone provider is unavailable.');
  // The spread keeps Jini's readiness, which the mic button follows.
  return { ...speech, createCapture: () => browserCapture(speech.createCapture(), report) };
}

export function selectMicrophoneSource({ provider, bridge, ports, report = () => {} }: {
  provider?: AudioProvider; bridge?: AudioBridge; ports: MicrophonePorts; report?: ReportFailure;
}): VoiceInputSource {
  if (!provider) return unavailable('Choose a microphone provider in Voice settings.');
  if (!provider.enabled) return unavailable('Enable the selected microphone plugin in Agent Plugins.');
  if (provider.kind === 'browser') return onDeviceSource(ports.browserProvider(provider), report);
  if (!bridge) return unavailable('The microphone provider is unavailable.');
  if (provider.credentialLabel && !provider.credentialId) return unavailable('Select a saved vault secret in Voice settings.');
  return ports.createServerSource({ bridge, provider: provider.id });
}

export function stopPlaybackOnCapture(source: VoiceInputSource, stopPlayback: () => void): VoiceInputSource {
  return {
    ...source,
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
