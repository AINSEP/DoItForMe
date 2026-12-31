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

const noRecognition = 'This browser does not support on-device speech recognition.';

async function prepare() {
  // Chromium's headless shell kills the page on any on-device speech call, so it cannot be caught
  // afterwards. Voice prepares itself at app start, which would crash every page a script drives.
  if (/HeadlessChrome/u.test(navigator.userAgent)) throw new Error(noRecognition);
  const { available, reason } = await recognition().prepare();
  if (available) return;
  if (unsupported.has(reason)) throw new Error(noRecognition);
  // Still asking for the pack after an install means the download did not happen. The browser gives no cause.
  if (reason === 'browser-language-pack-required') throw new Error('The browser could not download its speech pack. Check your internet connection and try again.');
  throw new Error('On-device speech is unavailable for your browser language.');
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
