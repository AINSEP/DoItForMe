import { bindOfficeDocuments } from './office-documents.ts';
import { z } from 'zod';
import { officeExportAction } from '../../../features/command-gate/main/index.ts';
import { createOfficeSession } from '@difm/notes-office';
import { command, type DesktopRegistry } from '../../commands/service.ts';
import { bindEmbeddedEditors, type EmbeddedSources } from '../../views/embedded.ts';
import type { DesktopLibrary } from './library-resources.ts';

export function bindViewEditors({ registry, sources, ...ports }: Omit<Parameters<typeof bindEmbeddedEditors>[0], keyof EmbeddedSources> & {
  sources: EmbeddedSources; registry: DesktopRegistry;
}) {
  const { store } = ports;
  const editors = bindEmbeddedEditors({ ...sources, ...ports });
  const officeSession = createOfficeSession();
  registry.register(command({ ...officeExportAction({
    read: editors.exportFile,
    check: ({ id, node }, chatId) => {
      if (!node) {
        if (editors.officeItem(id).trashed) throw new Error('Choose an active Office item.');
        return;
      }
      const { view, conversationId } = store.get({ id });
      if (!view.saved && conversationId !== chatId) throw new Error('This page is unavailable in this chat.');
    },
    save: async ({ name, bytes }, chatId, validate) => {
      const item = await sources.library.save({ name, source: 'office-export', validate,
        link: { kind: 'chat', targetId: chatId },
        stage: ({ name }) => sources.files.stageBytes({ name, bytes }),
      });
      return { name: item.name, reference: `LIB:${item.id}`, page: `#/library/${item.id}` };
    },
  }), output: z.unknown(), outputSchema: {} }));
  return { editors, officeSession };
}

export function viewDocumentSources(library: DesktopLibrary, notes: EmbeddedSources['notes']) {
  return {
    sources: { ...library, notes, officeDocuments: bindOfficeDocuments(library.sheets) },
    image: (reference: string) => {
      const item = library.library.get({ id: reference.slice(4) });
      return item?.kind === 'image' && item.shared;
    },
  };
}
