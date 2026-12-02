import { useState, type DragEvent } from 'react';
import type { SidebarMove, SidebarSection } from '../../contracts/sidebar.ts';

export type SidebarRow = { kind: 'section'; section: SidebarSection }
  | { kind: 'item'; section: SidebarSection; item: string };
type DropEdge = 'before' | 'after' | 'inside';
type SidebarDrop = { move: SidebarMove; edge: DropEdge; row: string };

export function sidebarRowId(row: SidebarRow) {
  return row.kind === 'section' ? `section-${row.section}` : `item-${row.item}`;
}

function targetDrop(source: SidebarRow | undefined, target: SidebarRow, event: DragEvent): SidebarDrop | undefined {
  if (!source || sidebarRowId(source) === sidebarRowId(target)) return;
  const { top, height } = event.currentTarget.getBoundingClientRect();
  const position = event.clientY < top + height / 2 ? 'before' : 'after';
  const row = sidebarRowId(target);
  if (source.kind === 'section') {
    if (target.kind === 'section') return { row, edge: position,
      move: { ...source, anchor: target.section, position } };
    return;
  }
  const anchor = target.kind === 'item' ? target.item : undefined;
  return { row, edge: anchor ? position : 'inside',
    move: { ...source, section: target.section, anchor, position } };
}

export function useSidebarDrag(move: (input: SidebarMove) => void) {
  const [source, setSource] = useState<SidebarRow>();
  const [hover, setHover] = useState<SidebarDrop>();
  const clear = () => { setSource(undefined); setHover(undefined); };
  const handle = (row: SidebarRow) => ({
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.setData('application/x-difm-sidebar', sidebarRowId(row));
      event.dataTransfer.effectAllowed = 'move';
      setSource(row);
    },
    onDragEnd: clear,
  });
  const target = (row: SidebarRow) => ({
    'data-drop-edge': hover?.row === sidebarRowId(row) ? hover?.edge : undefined,
    onDragOver: (event: DragEvent) => {
      const drop = targetDrop(source, row, event);
      if (!drop) { setHover(undefined); return; }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setHover(drop);
    },
    onDragLeave: (event: DragEvent) => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setHover(undefined);
    },
    onDrop: (event: DragEvent) => {
      const drop = targetDrop(source, row, event);
      if (!drop) return;
      event.preventDefault();
      clear();
      move(drop.move);
    },
  });
  return { handle, target };
}
