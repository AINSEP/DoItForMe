import { z } from 'zod';
import { libraryReference } from '../../contracts/library.ts';
import type { Library } from '@difm/library';
import type { LibraryFileStore } from './files.ts';

export const officeExportFile = z.strictObject({
  libraryId: z.uuid(), name: z.string(), reference: z.string(), path: z.string(),
});

export async function saveOfficeExports({ library, files }: { library: Library; files: LibraryFileStore },
  exports: readonly { name: string; bytes: Uint8Array; mime: string }[],
  { chatId, signal, validate }: { chatId?: string; signal?: AbortSignal; validate?: () => void }) {
  const items = await library.saveBatch({ inputs: exports.map(({ name, bytes, mime }) => ({
    name, source: 'office-export', link: chatId ? { kind: 'chat', targetId: chatId } : undefined,
    stage: ({ name }) => {
      signal?.throwIfAborted();
      return files.stageBytes({ name, bytes });
    },
    validate: ({ item }) => {
      signal?.throwIfAborted();
      validate?.();
      if (item.mime !== mime) throw new Error('The export did not produce the requested file format.');
    },
  })) });
  return items.map((item) => ({ libraryId: item.id, name: item.name, reference: libraryReference(item), path: `#/library/${item.id}` }));
}
