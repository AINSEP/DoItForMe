import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioProvider } from './audio-browser.mjs';

function install(t, key, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, key, previous);
    else Reflect.deleteProperty(globalThis, key);
  });
}

function recognizer(t, { status = 'available', onDevice = true } = {}) {
  const made = [];
  const installed = [];
  class Recognition {
    static available() { return Promise.resolve(installed.length ? 'available' : status); }
    static install(options) { installed.push(options); return Promise.resolve(true); }
    constructor() { made.push(this); if (onDevice) this.processLocally = false; }
    start() { queueMicrotask(() => this.onstart?.()); }
    stop() { queueMicrotask(() => this.onend?.()); }
    abort() {}
    say(transcript) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal: true })] }); }
  }
  install(t, 'navigator', { language: 'fr-FR' });
  install(t, 'SpeechRecognition', Recognition);
  return { made, installed };
}

test('one source serves the page, so the speech pack is installed once', async (t) => {
  recognizer(t);
  assert.equal(audioProvider.speech(), audioProvider.speech());
});

test('recording stays on the device, uses the browser language and returns the final words', async (t) => {
  const { made } = recognizer(t);
  const capture = audioProvider.speech().createCapture();
  await capture.start();
  const active = made.at(-1);
  assert.equal(active.processLocally, true);
  assert.equal(active.lang, 'fr-FR');
  active.say(' bonjour ');
  assert.equal((await capture.stopAndTranscribe()).text, 'bonjour');
});

test('a browser that cannot keep audio on the device never starts recording', async (t) => {
  recognizer(t, { onDevice: false });
  const speech = audioProvider.speech();
  await assert.rejects(speech.createCapture().start(), { code: 'browser-on-device-unsupported' });
  assert.deepEqual(await speech.isAvailable(), { available: false, reason: 'browser-on-device-unsupported' });
});

test('a refused microphone is reported as such', async (t) => {
  const { made } = recognizer(t);
  const capture = audioProvider.speech().createCapture();
  await capture.start();
  made.at(-1).onerror({ error: 'not-allowed' });
  await assert.rejects(capture.stopAndTranscribe(), { code: 'microphone-access-denied' });
});

test('a headless browser is never asked about on-device speech, which would crash its page', async (t) => {
  const { installed } = recognizer(t, { status: 'downloadable' });
  install(t, 'navigator', { language: 'fr-FR', userAgent: 'Mozilla/5.0 HeadlessChrome/159.0.0.0' });
  const available = t.mock.method(globalThis.SpeechRecognition, 'available');
  const speech = audioProvider.speech();
  assert.deepEqual(await speech.isAvailable(), { available: false, reason: 'browser-on-device-unsupported' });
  await speech.prepare();
  assert.equal(available.mock.callCount(), 0);
  assert.deepEqual(installed, []);
});

test('preparing installs a downloadable language', async (t) => {
  const { installed } = recognizer(t, { status: 'downloadable' });
  await audioProvider.speech().prepare();
  assert.deepEqual(installed, [{ langs: ['fr-FR'], processLocally: true }]);
});

function speaker(t, fail) {
  const spoken = [];
  const voices = [
    { voiceURI: 'en', name: 'English', lang: 'en-US', localService: true, default: true },
    { voiceURI: 'fr', name: 'French', lang: 'fr-FR', localService: true, default: false },
    { voiceURI: 'cloud', name: 'Cloud', lang: 'fr-FR', localService: false, default: false },
  ];
  install(t, 'navigator', { language: 'fr-FR' });
  install(t, 'SpeechSynthesisUtterance', class { constructor(text) { this.text = text; } });
  install(t, 'speechSynthesis', {
    getVoices: () => voices,
    cancel() {},
    speak(line) {
      spoken.push(line);
      queueMicrotask(() => (fail ? line.onerror?.({ error: 'synthesis-failed' }) : line.onend?.()));
    },
  });
  return spoken;
}

test('spoken replies use local voices only, matching the browser language by default', async (t) => {
  const spoken = speaker(t);
  const signal = new AbortController().signal;
  assert.deepEqual(audioProvider.voices(), [{ id: 'en', label: 'English (en-US)' }, { id: 'fr', label: 'French (fr-FR)' }]);
  await audioProvider.speak({ text: 'salut', voice: '', speed: 1.5, signal });
  assert.equal(spoken[0].voice.voiceURI, 'fr');
  assert.equal(spoken[0].rate, 1.5);
  await assert.rejects(audioProvider.speak({ text: 'salut', voice: 'cloud', speed: 1, signal }), /Choose an available local voice/u);
  assert.equal(spoken.length, 1);
});

test('a playback failure says how to retry', async (t) => {
  speaker(t, true);
  await assert.rejects(audioProvider.speak({ text: 'salut', voice: 'fr', speed: 1, signal: new AbortController().signal }),
    /Use Play reply to retry/u);
});
