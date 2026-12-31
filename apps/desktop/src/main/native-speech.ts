import path from 'node:path';
import { buildDefaultTranscriptionPort } from '@jini-ai/voice/macos';
import { registerNativeSpeechIpc } from '@jini-ai/voice/macos/desktop';
import { SPEECH_BRIDGE } from '../contracts/speech.ts';

type Registration = Parameters<typeof registerNativeSpeechIpc>[0];

// Jini turns these reason codes into the line the mic shows, so their prefixes are fixed.
const transcriberMessages = {
  compilerMissing: 'swiftc-not-found: install the Xcode command line tools.',
  compilerFailed: ({ stderr }: { stderr: string }) => `swiftc-failed: ${stderr}`,
  invalidOutput: () => 'The speech helper returned an unreadable answer.',
  cannotTranscribe: ({ reason }: { reason: string }) => `Speech recognition is unavailable (${reason}).`,
  recognitionFailed: ({ reason }: { reason: string }) => `Speech was not recognized: ${reason}`,
};

const ipcMessages = {
  senderRefused: 'Speech recognition refused an untrusted page.',
  invalidRate: 'The recording has an unsupported sample rate.',
  invalidSamples: 'The recording is not valid audio.',
  missingSenderGuard: 'Speech recognition needs a sender check.',
  tooManySamples: ({ maxSamples }: { maxSamples: number }) => `The recording is longer than ${maxSamples} samples.`,
};

/** On-device macOS recognition for the Mac app. Electron has no working Web Speech recognizer. */
export function wireNativeSpeech({ ipcMain, isTrustedFrame, userData, resources, platform }: {
  ipcMain: Registration['ipcMain'];
  isTrustedFrame: (input: { frameUrl: string }) => boolean;
  userData: string;
  /** Set in a packaged app, which ships the helper already built and signed. */
  resources: string | undefined;
  platform: string;
}) {
  const port = buildDefaultTranscriptionPort({ platform, host: {
    transcriptionMessages: {
      unsupportedPlatform: ({ platform: found }) => `unsupported-platform:${found}`,
      unavailable: transcriberMessages.cannotTranscribe,
    },
    mac: {
      binaryPath: path.join(userData, 'speech-helper', 'speech-helper'),
      ...(resources && { prebuiltBinaryPath: path.join(resources, 'speech-helper') }),
      messages: transcriberMessages,
      tempFilePrefix: 'difm-speech-',
    },
  } });
  return registerNativeSpeechIpc({
    ipcMain, port, host: { channelNamespace: SPEECH_BRIDGE.channelNamespace, messages: ipcMessages },
    isTrustedSender: ({ senderUrl }) => isTrustedFrame({ frameUrl: senderUrl }),
  });
}
