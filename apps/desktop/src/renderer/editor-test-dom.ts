import { JSDOM } from 'jsdom';
import type { TestContext } from 'node:test';
import * as React from 'react';

export type EditorElement = HTMLElement & {
  editor?: { on(event: 'destroy', listener: () => void): void; commands: { insertContent(html: string): boolean; insertContentAt(at: number, html: string): boolean }; state: { doc: { content: { size: number } } } };
};

/** A DOM that TipTap can run in. The mounted editor is torn down before the window closes. */
export async function openEditorDom(test: TestContext) {
  const { window } = new JSDOM('<main></main>', { url: 'https://difm.test/', pretendToBeVisual: true });
  const { document } = window;
  // ProseMirror measures the selection when a queued focus command scrolls to it.
  Object.assign(window.Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => new window.DOMRect(),
  });
  const globals = {
    window, document, HTMLElement: window.HTMLElement, Element: window.Element, Node: window.Node,
    DOMParser: window.DOMParser, MutationObserver: window.MutationObserver, FileReader: window.FileReader, Blob: window.Blob,
    getComputedStyle: window.getComputedStyle, ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body);
  test.after(async () => {
    // Tiptap exposes the editor on its DOM element for tests and destroys it after unmount.
    const editor = document.querySelector<EditorElement>('.tiptap')?.editor;
    const destroyed = editor && new Promise<void>((done) => editor.on('destroy', done));
    try {
      await React.act(() => root.unmount());
      await React.act(async () => {
        await destroyed;
        // A focus command can have already queued a frame before the editor was destroyed.
        await new Promise<void>((done) => window.requestAnimationFrame(() => done()));
      });
    } finally {
      window.close();
      for (const key of Object.keys(globals)) {
        if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  });
  return { window, document, root };
}
