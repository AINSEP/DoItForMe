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

function recognizer(t, { status = 'available', english = status, installs = true, onDevice = true } = {}) {
  const made = [];
  const installed = [];
  class Recognition {
    static available({ langs }) { return Promise.resolve(installed.length ? 'available' : langs[0] === 'en-US' ? english : status); }
    static install(options) { if (installs) installed.push(options); return Promise.resolve(installs); }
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

test('recording stays on the device, uses the browser language and returns the final words', async (t) => {
  const { made } = recognizer(t);
  const capture = audioProvider.createCapture();
  await capture.start();
  const active = made.at(-1);
  assert.equal(active.processLocally, true);
  assert.equal(active.lang, 'fr-FR');
  active.say(' bonjour ');
  assert.equal((await capture.stopAndTranscribe()).text, 'bonjour');
});

test('a browser that cannot keep audio on the device never starts recording', async (t) => {
  recognizer(t, { onDevice: false });
  await assert.rejects(audioProvider.createCapture().start(), { code: 'browser-on-device-unsupported' });
  await assert.rejects(audioProvider.prepare(), /does not support on-device/u);
});

test('a refused microphone is reported as such', async (t) => {
  const { made } = recognizer(t);
  const capture = audioProvider.createCapture();
  await capture.start();
  made.at(-1).onerror({ error: 'not-allowed' });
  await assert.rejects(capture.stopAndTranscribe(), { code: 'microphone-access-denied' });
});

test('a headless browser is never asked about on-device speech, which would crash its page', async (t) => {
  const { installed } = recognizer(t, { status: 'downloadable' });
  install(t, 'navigator', { language: 'fr-FR', userAgent: 'Mozilla/5.0 HeadlessChrome/159.0.0.0' });
  const available = t.mock.method(globalThis.SpeechRecognition, 'available');
  await assert.rejects(audioProvider.prepare(), /does not support on-device/u);
  assert.equal(available.mock.callCount(), 0);
  assert.deepEqual(installed, []);
});

test('preparing installs a downloadable language', async (t) => {
  const { installed } = recognizer(t, { status: 'downloadable' });
  await audioProvider.prepare();
  assert.deepEqual(installed, [{ langs: ['fr-FR'], processLocally: true }]);
});

const unsupportedBrowser = /does not support on-device speech/u;
const sentences = [
  ['a pack that does not arrive is reported as a failed download', { status: 'downloadable', installs: false }, /could not download its speech pack/u],
  ['a language the browser has no pack for is named as the problem', { status: 'unavailable', english: 'available' }, /unavailable for your browser language/u],
  ['so is one when the English pack is not downloaded yet', { status: 'unavailable', english: 'downloadable' }, /unavailable for your browser language/u],
  ['a browser with no on-device speech does not blame the language', { status: 'unavailable' }, unsupportedBrowser],
  ['an answer nobody knows does not blame the language', { status: 'soon' }, /^Error: Could not prepare on-device speech\.$/u],
];
for (const [name, browser, sentence] of sentences) {
  test(name, async (t) => {
    recognizer(t, browser);
    await assert.rejects(audioProvider.prepare(), sentence);
  });
}

test('a browser with no speech recognition at all says so', async (t) => {
  install(t, 'navigator', { language: 'fr-FR' });
  install(t, 'SpeechRecognition', undefined);
  install(t, 'webkitSpeechRecognition', undefined);
  await assert.rejects(audioProvider.prepare(), unsupportedBrowser);
});

test('a browser error becomes a plain sentence, except a wait for a click', async (t) => {
  recognizer(t, { status: 'downloadable' });
  t.mock.method(globalThis.SpeechRecognition, 'install', () => Promise.reject(new DOMException('raw detail', 'UnknownError')));
  await assert.rejects(audioProvider.prepare(), { message: 'Could not prepare on-device speech.' });
  t.mock.method(globalThis.SpeechRecognition, 'install', () => Promise.reject(new DOMException('click first', 'NotAllowedError')));
  await assert.rejects(audioProvider.prepare(), { name: 'NotAllowedError' });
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
