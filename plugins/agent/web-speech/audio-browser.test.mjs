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

function recognizer(t) {
  const made = [];
  class Recognition {
    constructor() { made.push(this); this.processLocally = false; }
    start() { queueMicrotask(() => this.onstart?.()); }
    stop() { queueMicrotask(() => this.onend?.()); }
    abort() {}
    say(transcript) { this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal: true })] }); }
  }
  install(t, 'navigator', { language: 'fr-FR' });
  install(t, 'SpeechRecognition', Recognition);
  return made;
}

test('recording uses the browser speech service in the browser language, with nothing to prepare', async (t) => {
  const made = recognizer(t);
  assert.equal(audioProvider.sendsToBrowserService, true);
  assert.equal(audioProvider.prepare, undefined);
  assert.deepEqual(await audioProvider.isAvailable(), { available: true });
  const capture = audioProvider.createCapture();
  await capture.start();
  const active = made.at(-1);
  assert.equal(active.processLocally, false);
  assert.equal(active.lang, 'fr-FR');
  active.say(' bonjour ');
  assert.equal((await capture.stopAndTranscribe()).text, 'bonjour');
});

test('a browser without speech recognition is reported unavailable', async (t) => {
  install(t, 'navigator', { language: 'fr-FR' });
  install(t, 'SpeechRecognition', undefined);
  install(t, 'webkitSpeechRecognition', undefined);
  assert.deepEqual(await audioProvider.isAvailable(), { available: false, reason: 'capture-unavailable' });
});
