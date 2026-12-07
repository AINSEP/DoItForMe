import { readFile } from 'node:fs/promises';
import { renderLocalSvg } from './composition/bridges/library-io.ts';
import { createTextPdf } from '@difm/pdf/node';
import { bindPhoneArtifacts as bindArtifacts } from './composition/bridges/chat-adapters.ts';
import type { DesktopLibrary } from './composition/bridges/library-resources.ts';
import type { PhoneRunStore } from './phone-run-store.ts';

export function bindPhoneArtifacts({ library, files, store }: DesktopLibrary & { store: PhoneRunStore }) {
  return bindArtifacts({ store, slot: {
    file: (id) => library.get({ id }),
    read: async ({ id }) => {
      const item = library.get({ id });
      return item && readFile(files.blobPath(item));
    },
    save: ({ name, bytes, limit, validate }) => library.save({ name, source: 'phone-run',
      stage: () => files.stageBytes({ name, bytes, limit }), validate }),
    pdf: createTextPdf,
    png: renderLocalSvg,
  } });
}
