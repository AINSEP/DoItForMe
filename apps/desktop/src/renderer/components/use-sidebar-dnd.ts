import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import type { SidebarMove } from '../../contracts/sidebar.ts';
import type { SidebarRow } from '../nav/sidebar-steps.ts';
import { SidebarDragSession } from './sidebar-drag-session.ts';
import { rowFromElement } from './sidebar-drop.ts';

/** Press-and-drag reordering for the sidebar's section headings and pages. */
export function useSidebarDnd({ enabled, onDrop, labelFor }: {
  enabled: boolean; onDrop: (move: SidebarMove, row: SidebarRow) => void; labelFor: (row: SidebarRow) => string;
}) {
  const [dragging, setDragging] = useState(false);
  const session = useRef<SidebarDragSession>(undefined);
  const drop = useRef(onDrop);
  drop.current = onDrop;
  useEffect(() => () => session.current?.finish(undefined), []);
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const root = event.currentTarget;
    if (!enabled || event.button !== 0 || event.ctrlKey || event.metaKey || session.current || root.closest('.is-rail')) return;
    const found = rowFromElement(event.target as Element);
    if (!found) return;
    session.current = new SidebarDragSession({
      root, ...found, label: labelFor(found.row), pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY },
      onStart: () => setDragging(true),
      onEnd: (move) => {
        session.current = undefined;
        setDragging(false);
        if (move) drop.current(move, found.row);
      },
    });
  };
  // Links are natively draggable; that browser drag would swallow the pointer events this relies on.
  const onDragStart = (event: DragEvent) => event.preventDefault();
  return { dragging, containerProps: { onPointerDown, onDragStart } };
}
