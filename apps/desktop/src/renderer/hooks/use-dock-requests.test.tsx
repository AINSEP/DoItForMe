import assert from 'node:assert/strict';
import { it, type TestContext } from 'node:test';
import { JSDOM } from 'jsdom';
import { act, useState } from 'react';
import * as React from 'react';
import { useStopRequests } from '@difm/chat/react';
import { useDockRequests } from './use-dock-requests.ts';
import { DRAWER_BELOW, useNarrowWindow } from './use-narrow-window.ts';

type Dock = ReturnType<typeof useDockRequests> & { setOpen: (open: boolean) => void };

/** The panel's open state, the running answer's Stop and the narrow layout, wired as the app wires them. */
async function mount(t: TestContext, { stopOnExit, running = true }: { stopOnExit?: boolean; running?: boolean }) {
  const { window } = new JSDOM('<main></main>');
  const media = Object.assign(new window.EventTarget(), { matches: false });
  Object.assign(window, { matchMedia: () => media });
  Object.assign(globalThis, { React, window, document: window.document, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const seen = { stops: 0, narrow: false, dock: undefined as Dock | undefined };
  const stop = () => { seen.stops += 1; };
  function Panel({ useDockHook = useDockRequests, useStopHook = useStopRequests, useNarrowHook = useNarrowWindow }) {
    const [open, setOpen] = useState(true);
    seen.dock = { ...useDockHook({ open, setOpen, stopOnExit }), setOpen };
    useStopHook(running, stop);
    seen.narrow = useNarrowHook({ below: DRAWER_BELOW });
    return null;
  }
  const root = createRoot(window.document.querySelector('main')!);
  t.after(async () => { await act(async () => root.unmount()); window.close(); });
  await act(async () => root.render(<Panel />));
  const dock = () => seen.dock!;
  const narrow = () => act(async () => { media.matches = true; media.dispatchEvent(new window.Event('change')); });
  return { seen, dock, narrow };
}

it('closing the chat stops the running answer when the setting is on', async (t) => {
  for (const close of [(dock: Dock) => dock.closeChat(), (dock: Dock) => dock.showDock(false), (dock: Dock) => dock.flipDock()]) {
    const { seen, dock } = await mount(t, { stopOnExit: true });
    await act(async () => close(dock()));
    assert.equal(seen.stops, 1);
  }
});

it("the assistant closing its own panel stops nothing, and a person's toggle does", async (t) => {
  for (const close of [(dock: Dock) => dock.showDock(false, true), (dock: Dock) => dock.flipDock(true)]) {
    const { seen, dock } = await mount(t, { stopOnExit: true });
    await act(async () => close(dock()));
    assert.equal(seen.stops, 0);
  }
  const { seen, dock } = await mount(t, { stopOnExit: true });
  await act(async () => dock().flipDock(false));
  assert.equal(seen.stops, 1);
});

it('closing the chat leaves the answer running when the setting is off or unset', async (t) => {
  for (const stopOnExit of [false, undefined]) {
    const { seen, dock } = await mount(t, { stopOnExit });
    await act(async () => dock().closeChat());
    assert.equal(seen.stops, 0);
  }
});

it('a narrow window, a page change, opening and a second close stop nothing more', async (t) => {
  const { seen, dock, narrow } = await mount(t, { stopOnExit: true });
  await narrow();
  assert.equal(seen.narrow, true);
  await act(async () => dock().showDock(true));
  assert.equal(seen.stops, 0);
  // Leaving for the chat page hides the panel by its state alone, never through a close request.
  await act(async () => dock().setOpen(false));
  await act(async () => dock().closeChat());
  assert.equal(seen.stops, 0);
});

it('closing the chat with no answer running presses no Stop', async (t) => {
  const { seen, dock } = await mount(t, { stopOnExit: true, running: false });
  await act(async () => dock().closeChat());
  assert.equal(seen.stops, 0);
});
