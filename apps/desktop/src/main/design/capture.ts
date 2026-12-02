import { imageContent } from './images.ts';
import type { DesignStore } from './store.ts';

const captureWaitMs = 30_000;

/** The open board renders and captures screens; commands wait briefly for a capture of the newest revision. */
export function createCaptureWaits() {
  const waiting = new Map<string, Set<() => void>>();
  const notify = (screenId: string) => {
    for (const resolve of waiting.get(screenId) ?? []) resolve();
    waiting.delete(screenId);
  };
  const wait = (screenId: string, signal?: AbortSignal) => new Promise<void>((resolve) => {
    const listeners = waiting.get(screenId) ?? new Set();
    waiting.set(screenId, listeners);
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      listeners.delete(done);
      resolve();
    };
    const timer = setTimeout(done, captureWaitMs);
    timer.unref?.();
    signal?.addEventListener('abort', done, { once: true });
    listeners.add(done);
  });
  return { notify, wait };
}

export type CaptureWaits = ReturnType<typeof createCaptureWaits>;

function markupReply(store: DesignStore, boardId: string, screenId: string) {
  const found = store.media.markup(boardId, screenId);
  if (!found) throw new Error('The owner has not marked up this screen yet.');
  return { content: [imageContent(found.data, 'Owner markup'), { type: 'text', text: `Owner notes: ${found.note.trim() || '(none; follow the marks in the image)'}` }] };
}

export async function captureScreen({ store, waits, boardId, screenId, markup, signal }: {
  store: DesignStore; waits: CaptureWaits; boardId: string; screenId: string; markup?: boolean; signal?: AbortSignal;
}) {
  if (markup) return markupReply(store, boardId, screenId);
  const screen = store.screen(boardId, screenId);
  let shot = store.media.thumbnail(boardId, screenId);
  if (shot?.revision !== screen.revision) {
    await waits.wait(screenId, signal);
    shot = store.media.thumbnail(boardId, screenId);
  }
  if (!shot?.thumbnail) throw new Error('The screen has not been rendered yet. Ask the owner to open this board in Studio › Design, then capture again.');
  const stale = shot.revision !== shot.current ? ' This capture is from an earlier revision; the board was not open to render the newest one.' : '';
  const text = `${screen.title}: ${screen.frame} frame, ${Math.round(screen.width)}×${Math.round(screen.height)} CSS px, revision ${screen.revision}.${stale}`;
  return { content: [imageContent(shot.thumbnail, screen.title), { type: 'text', text }] };
}
