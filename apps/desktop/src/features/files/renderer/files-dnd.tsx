import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { useT } from '@jini-ai/ui';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { FilesSnapshot } from '../contracts/index.ts';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import { folderOf, isFolderRow, movableTargets } from './files-model.ts';

type DropData = { folder: string | null };
const DragState = createContext<{ valid: (folder: string | null) => boolean }>({ valid: () => false });

/** A folder accepts the drag unless it is one of the moved folders or inside one, or every item is already there. */
export function canDrop(snapshot: FilesSnapshot, ids: readonly string[], folder: string | null) {
  const folders = new Set(ids.filter(isFolderRow).map(folderOf));
  if (folder && !movableTargets(snapshot.folders, folders).some((entry) => entry.id === folder)) return false;
  const parentOf = (id: string) => (isFolderRow(id)
    ? snapshot.folders.find((entry) => entry.id === folderOf(id))?.parentId
    : snapshot.items.find((entry) => entry.key === id)?.folderId) ?? null;
  return ids.some((id) => parentOf(id) !== folder);
}

/** A drop zone for a folder (null is the top level). `id` must be unique per zone. */
export function useFolderDrop(id: string, folder: string | null | undefined) {
  const { valid } = useContext(DragState);
  const disabled = folder === undefined;
  const { setNodeRef, isOver } = useDroppable({ id, disabled, data: { folder } satisfies Partial<DropData> });
  return { setNodeRef, over: isOver && !disabled && valid(folder ?? null) };
}

/** A draggable row that is also a drop zone when it is a folder. */
export function useRowDrag(rowId: string) {
  const drag = useDraggable({ id: rowId });
  const drop = useFolderDrop(`row:${rowId}`, isFolderRow(rowId) ? folderOf(rowId) : undefined);
  const { setNodeRef: dragRef } = drag;
  const { setNodeRef: dropRef } = drop;
  const ref = useCallback((node: HTMLElement | null) => { dragRef(node); dropRef(node); }, [dragRef, dropRef]);
  return { ref, listeners: drag.listeners, dragging: drag.isDragging, over: drop.over };
}

function useAnnouncements(count: number): Announcements {
  const t = useT();
  const label = count === 1 ? t('1 item') : t('{count} items', { count });
  return {
    onDragStart: () => t('Picked up {items}.', { items: label }),
    onDragOver: ({ over }) => (over ? t('Over a folder.') : t('Not over a folder.')),
    onDragEnd: ({ over }) => (over ? t('Dropped {items}.', { items: label }) : t('Drag cancelled.')),
    onDragCancel: () => t('Drag cancelled.'),
  };
}

export function FilesDnd({ snapshot, selected, select, moveTo, children }: {
  snapshot?: FilesSnapshot; selected: ReadonlySet<string>; select: (ids: string[]) => void;
  moveTo: (ids: string[], folder: string | null) => void; children: ReactNode;
}) {
  const t = useT();
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }));
  const [dragging, setDragging] = useState<string[]>();
  const valid = useCallback((folder: string | null) => Boolean(snapshot && dragging && canDrop(snapshot, dragging, folder)), [snapshot, dragging]);
  const state = useMemo(() => ({ valid }), [valid]);
  const start = ({ active }: DragStartEvent) => {
    const id = String(active.id);
    if (!selected.has(id)) select([id]);
    setDragging(selected.has(id) ? [...selected] : [id]);
  };
  const end = ({ over }: DragEndEvent) => {
    const target = over?.data.current as DropData | undefined;
    if (dragging && target && valid(target.folder)) moveTo(dragging, target.folder);
    setDragging(undefined);
  };
  const count = dragging?.length ?? 0;
  return <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={start} onDragEnd={end} onDragCancel={() => setDragging(undefined)}
    accessibility={{ announcements: useAnnouncements(count), screenReaderInstructions: { draggable: t('To move files with the keyboard, use Move to in the context menu.') } }}>
    <DragState.Provider value={state}>{children}</DragState.Provider>
    <DragOverlay dropAnimation={null}>{count > 0 && <div className="difm-files-drag">
      <Glyph name={count > 1 ? 'file-copy-2-line' : 'file-line'} size={18} />
      <span>{count === 1 ? t('1 item') : t('{count} items', { count })}</span>
    </div>}</DragOverlay>
  </DndContext>;
}
