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
const wrongLanguage = 'On-device speech is unavailable for your browser language.';
// Still asking for the pack after an install means the download did not happen. The browser gives no cause.
const notDownloaded = 'The browser could not download its speech pack. Check your internet connection and try again.';
const notPrepared = 'Could not prepare on-device speech.';

// Chromium answers "unavailable" both for a language it has no pack for and when it cannot do on-device
// speech at all. Chrome's on-device speech has US English, so asking for that tells the two apart.
async function offersUsEnglish() {
  if (navigator.language === 'en-US') return false;
  const english = await createOnDeviceWebSpeechVoiceSource({ language: 'en-US' }).isAvailable();
  return english.available || english.reason === 'browser-language-pack-required';
}

async function problemWith(reason) {
  if (unsupported.has(reason)) return noRecognition;
  if (reason === 'browser-language-pack-required') return notDownloaded;
  if (reason !== 'browser-language-unavailable') return notPrepared;
  return await offersUsEnglish() ? wrongLanguage : noRecognition;
}

async function preparationProblem() {
  const { available, reason } = await recognition().prepare();
  return available ? undefined : problemWith(reason);
}

async function prepare() {
  // Chromium's headless shell kills the page on any on-device speech call, so it cannot be caught
  // afterwards. Voice prepares itself at app start, which would crash every page a script drives.
  if (/HeadlessChrome/u.test(navigator.userAgent)) throw new Error(noRecognition);
  const problem = await preparationProblem().catch((error) => {
    // The browser wants a click or key press first; the app waits for one and asks again.
    if (error?.name === 'NotAllowedError') throw error;
    throw new Error(notPrepared, { cause: error });
  });
  if (problem) throw new Error(problem);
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
