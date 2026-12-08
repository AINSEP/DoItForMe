import { PDF_CHANNELS } from '@difm/contracts';
import { LIBRARY_CHANNELS } from '../../../contracts/library.ts';
import { visibleItem } from '@difm/library-media/tools';
import type { VisibleDocument } from '@difm/documents';
import type { DesktopLibrary } from './library-resources.ts';
import type { ServicePorts } from '../ports.ts';

export function visibleDocument(library: DesktopLibrary['library']): VisibleDocument {
  return (input) => visibleItem({ ...input, library });
}

export function libraryDocumentChanged({ publishChange }: Pick<ServicePorts, 'publishChange'>) {
  return () => {
    publishChange({ channel: LIBRARY_CHANNELS.changed });
    publishChange({ channel: PDF_CHANNELS.changed });
  };
}
