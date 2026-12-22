import assert from 'node:assert/strict';
import { it } from 'node:test';
import { runInNewContext } from 'node:vm';
import { widgetDocument } from './widget-frame.ts';

it('a widget frame applies the host theme without handing it to the widget as data', () => {
  const style = { colorScheme: '', values: {} as Record<string, string>,
    setProperty(name: string, value: string) { this.values[name] = value; } };
  const listeners: ((message: unknown) => void)[] = [];
  const parent = { postMessage: () => {} };
  const window = { addEventListener: (_: string, listener: (message: unknown) => void) => { listeners.push(listener); },
    removeEventListener: () => {} } as Record<string, unknown>;
  const document = { addEventListener: () => {}, documentElement: { style } };
  const received: unknown[] = [];
  const script = 'window.difmWidget.subscribe((data) => record(data));';
  const code = widgetDocument('token', script).html.split('<script>')[1]!.split('</script>')[0]!;
  runInNewContext(code, { window, parent, document, record: (data: unknown) => received.push(data) });
  const port = {} as { onmessage(event: { data: unknown }): void };
  listeners[0]!({ source: parent, data: { token: 'token' }, ports: [port] });
  port.onmessage({ data: { difmTheme: { scheme: 'dark', tokens: { '--fg': 'white' } } } });
  port.onmessage({ data: { props: {} } });

  assert.equal(style.colorScheme, 'dark');
  assert.equal(style.values['--fg'], 'white');
  assert.deepEqual(received, [{ props: {} }]);
});
