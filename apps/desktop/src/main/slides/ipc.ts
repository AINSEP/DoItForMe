import type { DatabaseSync } from 'node:sqlite';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { deckChannels, deckRequest, slidesCommandIds, type SlideDeck } from '../../contracts/slides.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { DesktopLibrary } from '../library-wiring.ts';
import type { SlideAssets } from './assets.ts';
import { registerHtmlSlideCommands } from './html-tools.ts';
import { createImageCache, deckRender, hasHtml, type ImageCache } from './html.ts';
import type { OpenPage } from './render.ts';
import type { DeckStore } from './store.ts';
import { registerDeckCommands } from './tools.ts';

function isDeck(value: unknown): value is SlideDeck {
  return typeof value === 'object' && value !== null && Array.isArray((value as SlideDeck).slides) && typeof (value as SlideDeck).theme === 'string';
}

/** Owner-facing deck replies carry the compiled CSS and images that HTML slides need to render. */
async function withRender(result: unknown, images: ImageCache) {
  if (!isDeck(result) || !hasHtml(result)) return result;
  return { ...result, render: await deckRender(result, images) };
}

export function registerDecksIpc({ ipcMain, assertSender, store, assets, registry, db, library, openPage, navigate }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  store: DeckStore; assets: SlideAssets; registry: DesktopRegistry; db: DatabaseSync; library: DesktopLibrary; openPage: OpenPage;
  navigate?: (page: string) => void;
}) {
  const images = createImageCache(assets);
  registerDeckCommands({ registry, store, assets, navigate });
  registerHtmlSlideCommands({ registry, store, assets, images, openPage, library, db });
  ipcMain.handle(deckChannels.request, async (event, input: unknown) => {
    assertSender({ event });
    const { type, ...data } = deckRequest.parse(input);
    return withRender(await registry.invoke(slidesCommandIds[type] ?? `deck.${type}`, data, userCall()), images);
  });
}
