import { PDF_CHANNELS } from '../../../contracts/pdf.ts';
import { LIBRARY_CHANNELS } from '../../../contracts/library.ts';
import { type DesktopCommands, type DesktopRegistry } from '../../commands/service.ts';
import type { IpcMainInvokeEvent } from 'electron';
import { deckChannels } from '../../../contracts/slides.ts';
import { bindSlideAssets } from '../../slides/assets.ts';
import { registerDecksIpc } from '../../slides/ipc.ts';
import { createDeckStore } from '../../slides/store.ts';
import { openDesktopDatabase } from '../../desktop-database.ts';
import { startDesktopLibrary } from '../../library-wiring.ts';
import type { ServicePorts } from '../ports.ts';

export function wireDecks({ db, publishChange, ipcMain, assertSender, library, registry, commands }: Pick<ServicePorts, 'publishChange' | 'ipcMain'> & {
  db: ReturnType<typeof openDesktopDatabase>['db']; registry: DesktopRegistry; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  library: Awaited<ReturnType<typeof startDesktopLibrary>>; commands: DesktopCommands;
}) {
  const store = createDeckStore({ db, changed: () => publishChange({ channel: deckChannels.changed }) });
  const assets = bindSlideAssets(library);
  registerDecksIpc({ db, ipcMain, assertSender, store, assets, registry, library, navigate: (page) => { commands.navigate({ page }); } });
}

export function libraryDocumentChanged({ publishChange }: Pick<ServicePorts, 'publishChange'>) {
  return () => {
    publishChange({ channel: LIBRARY_CHANNELS.changed });
    publishChange({ channel: PDF_CHANNELS.changed });
  };
}

export function mountDocumentSurfaces(ports: Parameters<typeof wireDecks>[0]) {
  wireDecks(ports);
}
