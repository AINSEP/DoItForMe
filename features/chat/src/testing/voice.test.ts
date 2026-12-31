import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import type { AudioBridge, AudioProvider } from '@difm/contracts/audio';
import { createFakeVoiceSource, performSpaceHold } from '@jini-ai/voice/testing';
import { selectMicrophoneSource, stopPlaybackOnCapture } from '../react/audio/microphone-source.ts';
import { bindVoiceShortcut } from '../react/audio/voice-shortcut.ts';


const provider = {
  id: 'chosen-provider', name: 'Chosen', kind: 'server', enabled: true, transcribe: true, synthesize: false,
} satisfies AudioProvider;
const bridge = Object.create(null) as AudioBridge;

test('server capture stays bound to the selected settings ID and vault requirement', async () => {
  const chosen: string[] = [];
  const source = {
    async isAvailable() { return { available: true }; },
    createCapture: () => assert.fail('Source selection must not acquire a microphone'),
  };
  const ports = {
    browserProvider: () => undefined,
    createServerSource: ({ provider: id }: { provider: string }) => { chosen.push(id); return source; },
  };
  assert.equal(selectMicrophoneSource({ provider, bridge, ports }), source);
  assert.equal((await selectMicrophoneSource({ provider: { ...provider, credentialLabel: 'Key' }, bridge, ports }).isAvailable()).available, false);
  assert.deepEqual(chosen, ['chosen-provider']);
});

test('a recognizer on this device that cannot run gives its own reason instead of offering the mic', async () => {
  const reason = 'no-recognizer-for-locale';
  const source = selectMicrophoneSource({ provider: { ...provider, kind: 'browser' }, ports: {
    browserProvider: () => ({ speech: () => ({
      async isAvailable() { return { available: false, reason }; },
      createCapture: () => assert.fail('An unavailable recognizer must not record'),
    }) }),
    createServerSource: () => assert.fail('A browser provider records on this device'),
  } });
  assert.deepEqual(await source.isAvailable(), { available: false, reason });
});

test('the mic button can follow the readiness of the chosen recognizer, also while replies are stopped for it', () => {
  const readiness = { getState: () => ({ status: 'downloading' as const }), subscribe: () => () => {} };
  const source = selectMicrophoneSource({ provider: { ...provider, kind: 'browser' }, ports: {
    browserProvider: () => ({ speech: () => ({
      readiness,
      async isAvailable() { return { available: true }; },
      createCapture: () => assert.fail('Source selection must not acquire a microphone'),
    }) }),
    createServerSource: () => assert.fail('A browser provider records on this device'),
  } });
  assert.equal(stopPlaybackOnCapture(source, () => {}).readiness, readiness);
});

test('browser settings select the same installed capture and starting it stops spoken replies', async () => {
  const calls: string[] = [];
  let heard = 'hello';
  const source = selectMicrophoneSource({
    provider: { ...provider, kind: 'browser' },
    bridge,
    ports: {
      browserProvider: (selected) => {
        assert.equal(selected?.id, provider.id);
        return { speech: () => ({
          async isAvailable() { return { available: true }; },
          createCapture: () => ({
            async start() { calls.push('microphone'); },
            async stopAndTranscribe() {
              calls.push('release');
              return { text: heard, elapsedMs: 1 };
            },
            async cancel() {},
          }),
        }) };
      },
      createServerSource: () => assert.fail('Browser voice must use the browser provider'),
    },
  });
  const capture = stopPlaybackOnCapture(source, () => calls.push('playback stopped')).createCapture();
  await capture.start();
  assert.deepEqual(calls, ['microphone', 'playback stopped']);
  assert.equal((await capture.stopAndTranscribe()).text, 'hello');
  assert.deepEqual(calls, ['microphone', 'playback stopped', 'release']);
  heard = '';
  await assert.rejects(source.createCapture().stopAndTranscribe(), /No speech was detected\./u);
});

function installProperty(t: TestContext, target: object, key: string, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, value });
  t.after(() => {
    if (previous) Object.defineProperty(target, key, previous);
    else Reflect.deleteProperty(target, key);
  });
}

test('Alt+Shift+V holds and releases with a modifier, ignores repeats and respects modal dialogs', (t) => {
  const { window } = new JSDOM();
  let unbind: (() => void) | undefined;
  t.after(() => {
    unbind?.();
    window.close();
  });
  installProperty(t, globalThis, 'window', window);
  installProperty(t, globalThis, 'document', window.document);
  const calls: string[] = [];
  unbind = bindVoiceShortcut({ startHold: () => { calls.push('start'); return true; }, endHold: () => calls.push('stop'), cancelHold: () => calls.push('cancel') });
  const press = (repeat = false) => window.dispatchEvent(new window.KeyboardEvent('keydown', {
    code: 'KeyV', key: 'V', altKey: true, shiftKey: true, repeat, cancelable: true,
  }));
  assert.equal(press(), false);
  press(true);
  window.dispatchEvent(new window.KeyboardEvent('keyup', { key: 'Alt' }));
  window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'KeyV' }));
  // Jini keeps its closed dialogs in the page, still marked modal.
  const dialog = window.document.createElement('dialog');
  dialog.setAttribute('aria-modal', 'true');
  window.document.body.append(dialog);
  assert.equal(press(), false);
  window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'KeyV' }));
  dialog.open = true;
  window.document.body.append(dialog);
  assert.equal(press(), true);
  assert.deepEqual(calls, ['start', 'stop', 'start', 'stop']);
});

function installVoiceDom(t: TestContext, window: JSDOM['window']) {
  installProperty(t, globalThis, 'window', window);
  installProperty(t, globalThis, 'document', window.document);
  installProperty(t, globalThis, 'MutationObserver', window.MutationObserver);
  installProperty(t, globalThis, 'Event', window.Event);
  installProperty(t, globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
}

async function mountVoiceComposer(t: TestContext, previews: readonly string[] = []) {
  const { window } = new JSDOM('<main></main>');
  let unmount: (() => Promise<void>) | undefined;
  t.after(async () => {
    await unmount?.();
    window.close();
  });
  installVoiceDom(t, window);
  const React = await import('react');
  const { act, createElement: element } = React;
  installProperty(t, globalThis, 'React', React);
  const { createRoot } = await import('react-dom/client');
  const { useChatAudio } = await import('../react/audio/ChatAudio.tsx');
  const start = t.mock.fn();
  const fake = createFakeVoiceSource({ transcript: previews.at(-1) ?? 'dictated', previews });
  const source = {
    isAvailable: () => fake.isAvailable(),
    createCapture() {
      const capture = fake.createCapture();
      return { ...capture, start: (options?: Parameters<typeof capture.start>[0]) => { start(); return capture.start(options); } };
    },
  };
  const insert = t.mock.fn();
  function Composer({ useAudio }: { useAudio: typeof useChatAudio }) {
    const audio = useAudio({
      bridge, active: true, insert, listen: { current: null },
      settings: { providers: [provider], preferences: { microphone: provider.id, replies: null, voiceNotes: null, voice: '', speed: 1 } },
      ui: { useT: () => (key) => key, IconButton: () => null },
      voicePorts: { browserProvider: noBrowser, createServerSource: serverSource, speakViaServer: async () => {} },
    });
    return element('div', { className: 'jini-composer' },
      element('textarea', { className: 'jini-composer-input' }), audio.controls);
  }
  function noBrowser() { return undefined; }
  function serverSource() { return source; }
  const parent = window.document.querySelector('main');
  assert.ok(parent);
  const root = createRoot(parent);
  unmount = async () => act(async () => root.unmount());
  await act(async () => root.render(element(Composer, { useAudio: useChatAudio })));
  const textarea = parent.querySelector('textarea');
  assert.ok(textarea);
  const space = (type: 'keydown' | 'keyup', options: KeyboardEventInit = {}) =>
    textarea.dispatchEvent(new window.KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true, cancelable: true, ...options }));
  return { act, textarea, space, start, insert };
}

test('an empty composer handles Space hold through Jini and inserts only after release', async (t) => {
  const { act, textarea, space, start, insert } = await mountVoiceComposer(t);
  const waitForHold = () => new Promise<void>((resolve) => setTimeout(resolve, 470));

  assert.equal(space('keydown'), true);
  space('keyup');
  await act(waitForHold);
  assert.equal(start.mock.callCount(), 0);

  textarea.value = '';
  space('keydown', { isComposing: true });
  await act(waitForHold);
  space('keyup');
  assert.equal(start.mock.callCount(), 0);

  assert.equal(space('keydown'), true);
  textarea.value = ' ';
  await act(waitForHold);
  assert.equal(textarea.value, '');
  assert.equal(start.mock.callCount(), 1);
  assert.equal(insert.mock.callCount(), 0);
  await act(async () => { space('keyup'); });
  assert.deepEqual(insert.mock.calls[0]?.arguments, ['dictated']);
});

test('holding Space in a draft shows the words as they are heard and leaves one final copy', async (t) => {
  const { act, textarea, start, insert } = await mountVoiceComposer(t, ['buy', 'buy oat milk']);
  textarea.value = 'Remind me to';
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  let heard = '';
  await act(() => performSpaceHold({ textarea }, {
    holdMs: 700,
    wait: async (ms) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      heard = textarea.value;
    },
  }));
  assert.equal(start.mock.callCount(), 1);
  assert.equal(heard, 'Remind me to buy oat milk');
  assert.equal(textarea.value, 'Remind me to');
  assert.deepEqual(insert.mock.calls.map((call) => call.arguments), [['buy oat milk']]);
});

test('releasing Alt+Shift+V during a Space hold keeps recording until Space is released', async (t) => {
  const { act, space, start, insert } = await mountVoiceComposer(t);
  space('keydown');
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 470)));
  assert.equal(start.mock.callCount(), 1);
  await act(async () => {
    window.dispatchEvent(new window.KeyboardEvent('keydown', { code: 'KeyV', altKey: true, shiftKey: true }));
    window.dispatchEvent(new window.KeyboardEvent('keyup', { code: 'KeyV' }));
  });
  assert.equal(insert.mock.callCount(), 0);
  await act(async () => { space('keyup'); });
  assert.deepEqual(insert.mock.calls.map((call) => call.arguments), [['dictated']]);
});
