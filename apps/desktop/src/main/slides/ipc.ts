import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { DatabaseSync } from 'node:sqlite';
import { deckChannels, deckRequest } from '../../contracts/slides.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { SlideAssets } from './assets.ts';
import type { DeckStore } from './store.ts';
import { registerDeckCommands } from './tools.ts';
import { createSlideDocuments } from './html.ts';
import { registerSlideReview } from './review.ts';

export function registerDecksIpc({ ipcMain, assertSender, db, ...ports }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  db: DatabaseSync; store: DeckStore; assets: SlideAssets; registry: DesktopRegistry;
} & Pick<Parameters<typeof registerDeckCommands>[0], 'library' | 'navigate'>) {
  const documents = createSlideDocuments(ports.assets);
  registerDeckCommands({ ...ports, documents });
  registerSlideReview({ ...ports, db, documents });
  ipcMain.handle(deckChannels.request, (event, input: unknown) => {
    assertSender({ event });
    const { type, ...data } = deckRequest.parse(input);
    return ports.registry.invoke(`deck.${type}`, data, userCall());
  });
}
