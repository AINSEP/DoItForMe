import type { OfficeDocumentsSlot, OfficeEditorInput } from '@difm/contracts';

/** Views supplies the embedded editor. Office keeps its item ownership and extra UI. */
export function officeDocumentEditor<Content>(
  editor: (props: OfficeEditorInput<Content> & { key: string; id: string; title: string }) => Content,
): OfficeDocumentsSlot<Content> {
  return ({ item, extra }) => editor({ item, extra, key: item.id, id: item.id, title: item.title });
}
