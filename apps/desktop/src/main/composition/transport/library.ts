import { LIBRARY_CHANNELS } from '@difm/contracts';
import { requestInput, scanCommandIds } from '@difm/library-media/tools';
import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { z } from 'zod';
import { createCheckedIpc } from './handle-ipc.ts';
import { userCall, type DesktopRegistry } from '../../commands/service.ts';

const libraryCommandAliases = {
  ...scanCommandIds,
  list: 'library.listLocal', pick: 'library.pick', get: 'library.getLocal', text: 'library.text',
  delete: 'library.delete', export: 'library.export', preview: 'library.preview', play: 'library.play',
  mediaState: 'library.mediaState', mediaReview: 'library.mediaReview', mediaUndo: 'library.mediaUndo',
  links: 'library.links', link: 'library.linkTask', unlink: 'library.unlink', tags: 'library.tags', share: 'library.share',
} as const satisfies Record<z.output<typeof requestInput>['type'], string>;
const libraryDropCommand = 'library.drop';

export function mountLibraryTransport({ ipcMain, assertSender, registry }: {
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void; registry: DesktopRegistry;
}) {
  const ipc = createCheckedIpc({ ipcMain, assertSender });
  ipc.handlePort(LIBRARY_CHANNELS.request, requestInput, ({ type, ...input }) => {
    return registry.invoke(libraryCommandAliases[type], input, userCall());
  });
  ipc.handleIpc(LIBRARY_CHANNELS.drop, (raw) => {
    return registry.invoke(libraryDropCommand, raw, userCall());
  });
}
