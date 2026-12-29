import { createBrowserSpeechSynthesis, createOnDeviceWebSpeechVoiceSource } from '@jini-ai/voice/browser';

const recognition = () => createOnDeviceWebSpeechVoiceSource({ language: navigator.language });
const synthesis = createBrowserSpeechSynthesis();
const unsupported = new Set(['capture-unavailable', 'browser-on-device-unsupported']);
const chooseVoice = 'Choose an available local voice in Voice settings.';
const playbackFailures = {
  'speech-unavailable': chooseVoice,
  'voice-unavailable': chooseVoice,
  'playback-failed': 'Could not play the browser voice. Use Play reply to retry.',
};

async function prepare() {
  const { available, reason } = await recognition().prepare();
  if (available) return;
  throw new Error(unsupported.has(reason) ? 'This browser does not support on-device speech recognition.'
    : 'On-device speech is unavailable for your browser language.');
}

const createCapture = () => recognition().createCapture();
const voices = () => synthesis.voices().map(({ id, label, language }) => ({ id, label: `${label} (${language})` }));
const onVoicesChanged = (listener) => synthesis.onVoicesChanged(listener);

async function speak({ text, voice, speed, signal }) {
  try {
    await synthesis.speak({ text }, { voiceId: voice || undefined, rate: speed, signal });
  } catch (error) {
    const message = playbackFailures[error?.code];
    throw message ? new Error(message, { cause: error }) : error;
  }
}

export const audioProvider = { prepare, createCapture, voices, onVoicesChanged, speak };
