import { createBrowserSpeechSynthesis, createOnDeviceWebSpeechVoiceSource } from '@jini-ai/voice/browser';

const synthesis = createBrowserSpeechSynthesis();
const chooseVoice = 'Choose an available local voice in Voice settings.';
const playbackFailures = {
  'speech-unavailable': chooseVoice,
  'voice-unavailable': chooseVoice,
  'playback-failed': 'Could not play the browser voice. Use Play reply to retry.',
};

// Jini says why on-device speech cannot run, so nothing is probed or mapped here.
let recognizer;
// One for the page, made when first asked for: each one Jini makes installs its speech pack on the next click or key press.
const speech = () => recognizer ??= createOnDeviceWebSpeechVoiceSource();

// Recognition is all Jini's, the retry of a failed pack download included; only voices and playback sentences are ours.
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

// Jini reports a headless browser as unsupported without asking it, which would crash its page.
export const audioProvider = { speech, voices, onVoicesChanged, speak };
