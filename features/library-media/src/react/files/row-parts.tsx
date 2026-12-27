import type { DragEvent, ReactNode } from 'react';
import type { FilesUi } from './ui.js';
import { acceptFolderDrop, startFolderDrag } from './folder-drag.js';
import type { Row } from './files-model.js';
import { CardActionButtons, cardFile, type CardRequest } from './CardActions.js';

// What a list row and a grid tile do alike: drag, take a drop when they are a folder, and offer the same actions.
export function rowDragProps({ row, rename, drop }: { row: Row; rename?: ReactNode; drop: (event: DragEvent, id: string) => void }) {
  const folder = row.type === 'folder' ? row.folder : undefined;
  return {
    draggable: !rename,
    onDragStart: (event: DragEvent) => startFolderDrag(event, row),
    onDragOver: folder ? (event: DragEvent) => { acceptFolderDrop(event); } : undefined,
    onDrop: folder ? (event: DragEvent) => drop(event, folder.id) : undefined,
  };
}

export function RowActions({ ui, row, manage, request }: { row: Row; manage: (row: Row) => void; request?: (request: CardRequest) => void } & { ui: FilesUi }) {
  const { IconButton, useFormats } = ui;
  const { t } = useFormats();
  return <span className="difm-folders-actions">
    {row.type === 'item' && request && <CardActionButtons file={cardFile(row.entry)} IconButton={IconButton} t={t} request={request} />}
    <IconButton icon="more-line" label={t('Actions for {name}', { name: row.name })} onClick={() => manage(row)} />
  </span>;
}
