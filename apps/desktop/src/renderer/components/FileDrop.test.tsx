import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { FileDropHint, useFileDrop } from './FileDrop.tsx';

function DropArea({ useDrop, receive, disabled }: {
  useDrop: typeof useFileDrop;
  receive: (files: File[]) => void;
  disabled: boolean;
}) {
  const drop = useDrop(receive, disabled);
  return <div {...drop.handlers}><FileDropHint label="Drop files" {...drop} /></div>;
}

function mount(t: TestContext) {
  const { window } = new JSDOM('<main></main>');
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  const host = window.document.querySelector('main')!;
  const root = createRoot(host);
  t.after(() => {
    act(() => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key);
  });
  return {
    host,
    file: new window.File(['sample'], 'sample.txt'),
    render: (node: ReactNode) => act(() => root.render(node)),
    drop: async (files: File[], items: unknown[] = []) => {
      const event = new window.Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files, items } });
      await act(async () => { host.firstElementChild!.dispatchEvent(event); });
      assert.equal(event.defaultPrevented, true);
    },
  };
}

function unreadableDirectory() {
  return {
    webkitGetAsEntry: () => ({
      isDirectory: true,
      createReader: () => ({
        readEntries: (_success: unknown, fail: (error: Error) => void) => fail(new Error('Synthetic read failure')),
      }),
    }),
  };
}

test('announces a coded directory-read error and clears it on the next successful file drop', async (t) => {
  const fixture = mount(t);
  const receive = t.mock.fn<(files: File[]) => void>();
  fixture.render(<DropArea useDrop={useFileDrop} receive={receive} disabled={false} />);
  await fixture.drop([], [unreadableDirectory()]);

  const error = fixture.host.querySelector('[role="alert"]');
  assert.equal(error?.getAttribute('data-error-code'), 'FILE_DROP_READ_FAILED');
  assert.match(error?.textContent ?? '', /Could not read one or more dropped files or folders/);
  assert.equal(receive.mock.callCount(), 0);

  await fixture.drop([fixture.file]);
  assert.equal(fixture.host.querySelector('[role="alert"]'), null);
  assert.deepEqual(receive.mock.calls.map((call) => call.arguments), [[[fixture.file]]]);
});

test('prevents native file delivery and directory traversal while disabled', async (t) => {
  const fixture = mount(t);
  const receive = t.mock.fn<(files: File[]) => void>();
  const webkitGetAsEntry = t.mock.fn(unreadableDirectory().webkitGetAsEntry);
  fixture.render(<DropArea useDrop={useFileDrop} receive={receive} disabled />);
  await fixture.drop([fixture.file], [{ webkitGetAsEntry }]);
  assert.equal(webkitGetAsEntry.mock.callCount(), 0);
  assert.equal(receive.mock.callCount(), 0);
  assert.equal(fixture.host.querySelector('[role="alert"]'), null);
});
