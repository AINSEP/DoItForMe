import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { deckChannels, deckRequest } from '../../contracts/slides.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { SlideAssets } from './assets.ts';
import type { DeckStore } from './store.ts';
import { registerDeckCommands } from './tools.ts';

export function registerDecksIpc({ ipcMain, assertSender, store, assets, registry }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  store: DeckStore; assets: SlideAssets; registry: DesktopRegistry;
}) {
  registerDeckCommands({ registry, store, assets });
  ipcMain.handle(deckChannels.request, (event, input: unknown) => {
    assertSender({ event });
    const { type, ...data } = deckRequest.parse(input);
    return registry.invoke(`deck.${type}`, data, userCall());
  });
}
