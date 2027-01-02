import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ComponentProps, type ReactNode } from 'react';
import * as React from 'react';
import { useSpokenReply, VoiceSettings } from '@difm/chat/react';
import { useLearningView, type LearningCommands } from '@difm/learning/react';

const t = (key: string) => key;
const bridged = (message: string) => new Error(`Error invoking remote method 'difm:command': Error: ${message}`);
const refusal = bridged('[DIFM_INPUT] Cannot run operation sample.save. Choose a saved key.');
const exception = bridged("Cannot read properties of undefined (reading 'id')");

async function mount(test: TestContext, node: ReactNode) {
  const { window } = new JSDOM('<main></main>', { url: 'http://localhost' });
  const { document } = window;
  Object.assign(globalThis, { React, window, document, HTMLElement: window.HTMLElement, Element: window.Element,
    Node: window.Node, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.querySelector('main')!;
  const root = createRoot(host);
  test.mock.method(console, 'warn', () => {});
  test.after(async () => {
    await act(async () => root.unmount());
    window.close();
  });
  await act(async () => root.render(node));
  return { window, host, alert: () => host.querySelector('[role="alert"]')?.textContent };
}

for (const [error, shown] of [[refusal, 'Choose a saved key.'], [exception, 'Could not save Voice settings.']] as const) {
  it(`Voice settings say: ${shown}`, async (test) => {
    const settings = { providers: [], preferences: { replies: false, speed: 1, voice: '' } };
    const props = { ui: { useT: () => t, browserProvider: () => undefined }, saveSettings: async () => { throw error; }, state: { settings, accept: () => {} } };
    const { window, host, alert } = await mount(test, <VoiceSettings {...props as unknown as ComponentProps<typeof VoiceSettings>} />);
    await act(async () => { host.querySelector('form')!.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
    assert.equal(alert(), shown);
  });
}

for (const [error, shown] of [[refusal, 'Choose a saved key.'], [exception, 'That did not work.']] as const) {
  it(`Learning says: ${shown}`, async (test) => {
    const fail = async () => { throw error; };
    const commands = { feed: fail, settings: fail, onChanged: () => () => {} } as unknown as LearningCommands;
    function Page() {
      const view = useLearningView({ commands, tab: 'feed', onTabChange: () => {} });
      return <p role="alert">{view.error}</p>;
    }
    assert.equal((await mount(test, <Page />)).alert(), shown);
  });
}

it('a spoken reply that fails says so in plain words', async (test) => {
  const options = {
    provider: { id: 'voice', kind: 'server', enabled: true }, preferences: { replies: true, voice: '', speed: 1 }, bridge: {},
    speakViaServer: async () => { throw exception; }, browserProvider: () => undefined, active: true, recording: false, listen: { current: null },
  } as unknown as Parameters<typeof useSpokenReply>[0];
  let play!: (text: string) => void;
  function Reply() {
    const reply = useSpokenReply(options);
    play = reply.play;
    return <p role="alert">{reply.error}</p>;
  }
  const { alert } = await mount(test, <Reply />);
  await act(async () => play('Hello'));
  assert.equal(alert(), 'Could not play the reply.');
});
