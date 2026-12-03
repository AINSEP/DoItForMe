import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { deckChannels, deckRequest } from '../../contracts/slides.ts';
import { userCall, type DesktopRegistry } from '../commands/service.ts';
import type { SlideAssets } from './assets.ts';
import type { DeckStore } from './store.ts';
import { registerDeckCommands } from './tools.ts';

export function registerDecksIpc({ ipcMain, assertSender, ...ports }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  store: DeckStore; assets: SlideAssets; registry: DesktopRegistry;
} & Pick<Parameters<typeof registerDeckCommands>[0], 'library' | 'navigate'>) {
  registerDeckCommands(ports);
  ipcMain.handle(deckChannels.request, (event, input: unknown) => {
    assertSender({ event });
    const { type, ...data } = deckRequest.parse(input);
    return ports.registry.invoke(`deck.${type}`, data, userCall());
  });
}
