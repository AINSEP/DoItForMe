import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import { deckChannels, deckRequest } from '../../contracts/slides.ts';
import type { SlideAssets } from './assets.ts';
import type { DeckStore } from './store.ts';

export function registerDecksIpc({ ipcMain, assertSender, store, assets }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  store: DeckStore; assets: SlideAssets;
}) {
  ipcMain.handle(deckChannels.request, (event, input: unknown) => {
    assertSender({ event });
    const parsed = deckRequest.safeParse(input);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Invalid deck request.');
    const request = parsed.data;
    switch (request.type) {
      case 'list': return store.list();
      case 'get': return store.get(request);
      case 'create': return store.create(request);
      case 'chart': return assets.chart(request.source);
      case 'image': return assets.image(request.reference);
      default: return store.edit(request);
    }
  });
}
