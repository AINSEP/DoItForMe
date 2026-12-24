import { CommandRefusal } from '@difm/commands';
import { maxDeckExportBytes, maxDeckSlides } from '@difm/contracts';
import type { DeckStore, SlideRenderer } from '@jini-ai/office/slides';

function assertSlideCount(next: number, previous = 0) {
  if (next > maxDeckSlides && next > previous) throw new CommandRefusal('INPUT', `A deck can have up to ${maxDeckSlides} slides.`);
}

/** The engine's store has no slide limit, so every create and edit that grows a deck passes through this one. */
export function limitSlides(store: DeckStore): DeckStore {
  return {
    ...store,
    create: (input, authorize) => store.create(input, (draft) => {
      assertSlideCount(draft.slides.length);
      authorize?.(draft);
    }),
    edit: (change, authorize) => store.edit(change, (next, previous) => {
      assertSlideCount(next.slides.length, previous.slides.length);
      authorize?.(next, previous);
    }),
  };
}

function assertExportSize(bytes: number) {
  if (bytes > maxDeckExportBytes) throw new Error('The slide export exceeds 64 MB.');
}

export function limitExports(renderer: SlideRenderer): SlideRenderer {
  return {
    capture: async (html, signal) => {
      const png = await renderer.capture(html, signal);
      assertExportSize(Buffer.byteLength(png, 'base64'));
      return png;
    },
    render: async (...args) => {
      const bytes = await renderer.render(...args);
      assertExportSize(bytes.byteLength);
      return bytes;
    },
  };
}
