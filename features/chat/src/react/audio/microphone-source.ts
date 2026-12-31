import type { PushToTalkCapture, VoiceInputSource } from '@jini-ai/voice';
import type { AudioBridge, AudioProvider } from '@difm/contracts/audio';
import type { ReadBrowserAudio } from './voice-ports.js';
import { NOT_READY, readinessFor, whenReady } from './voice-readiness.js';

export type MicrophonePorts = {
  browserProvider: ReadBrowserAudio;
  createServerSource(input: { bridge: AudioBridge; provider: string }): VoiceInputSource;
};

/** Receives a clearer reason than Jini's for the latest hold, or undefined when Jini's own will do. */
export type ReportFailure = (reason: string | undefined) => void;

// Jini reports both as "recording-failed", whose wording blames microphone access. It keeps the Web Speech code as the cause.
const SPEECH_FAILURES = new Map<unknown, string>([
  ['network', 'Speech recognition could not reach its service. Check your internet connection and try again.'],
  ['audio-capture', 'No sound could be captured. Check that a microphone is connected and selected, then try again.'],
]);

async function explained<T>(run: () => Promise<T>, report: ReportFailure): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    // A speech pack that could not be had already says why.
    report(cause === NOT_READY ? (error as Error).message : SPEECH_FAILURES.get(cause));
    throw error;
  }
}

function browserCapture(capture: PushToTalkCapture, report: ReportFailure): PushToTalkCapture {
  // The recognition service can fail before the user releases the hold. Jini keeps that failure and raises it on release.
  return {
    ...capture,
    start(options) {
      report(undefined);
      return explained(() => capture.start(options), report);
    },
    async stopAndTranscribe() {
      const transcript = await explained(() => capture.stopAndTranscribe(), report);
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

export function selectMicrophoneSource({ provider, bridge, ports, report = () => {} }: {
  provider?: AudioProvider; bridge?: AudioBridge; ports: MicrophonePorts; report?: ReportFailure;
}): VoiceInputSource {
  if (!provider) return unavailable('Choose a microphone provider in Voice settings.');
  if (!provider.enabled) return unavailable('Enable the selected microphone plugin in Agent Plugins.');
  if (provider.kind === 'browser') {
    const browser = ports.browserProvider(provider);
    const createCapture = browser?.createCapture;
    const prepared = () => {
      const capture = createCapture!();
      return browser?.prepare ? whenReady(capture, readinessFor(browser.prepare)) : capture;
    };
    return createCapture ? {
      async isAvailable() { return browser.isAvailable?.() ?? { available: true }; },
      createCapture: () => browserCapture(prepared(), report),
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
