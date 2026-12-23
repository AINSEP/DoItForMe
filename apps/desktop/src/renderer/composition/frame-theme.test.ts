import assert from 'node:assert/strict';
import { it } from 'node:test';
import { sendFrameTheme } from './frame-theme.ts';

it('sends the resolved theme to a view frame and again when it changes', () => {
  const root = { dataset: { theme: 'light' } as DOMStringMap };
  const sent: { difmTheme: { scheme: string; tokens: Record<string, string> } }[] = [];
  let change = () => {};
  let stopped = false;
  const stop = sendFrameTheme({ postMessage: (message) => { sent.push(message); } }, root,
    () => ({ getPropertyValue: (name) => ` ${root.dataset['theme']}${name} ` }),
    (_root, changed) => { change = changed; return () => { stopped = true; }; });
  root.dataset['theme'] = 'dark';
  change();
  stop();

  assert.deepEqual(sent.map(({ difmTheme }) => [difmTheme.scheme, difmTheme.tokens['--fg']]),
    [['light', 'light--fg'], ['dark', 'dark--fg']]);
  assert.equal(stopped, true);
});
