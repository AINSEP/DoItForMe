import { useEffect, useRef, useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { AdminNavItem } from '@jini-ai/core/contracts/site/nav';
import type { SidebarMove, SidebarRequest, SidebarSection } from '../../contracts/sidebar.ts';
import type { sidebarLayout } from '../nav/sidebar-layout.ts';
import { useSidebarDrag, sidebarRowId, type SidebarRow } from './sidebar-drag.ts';

type Groups = ReturnType<typeof sidebarLayout>['visible'];
type Direction = -1 | 1;

function itemStep(groups: Groups, groupIndex: number, itemIndex: number, direction: Direction): SidebarMove | undefined {
  const group = groups[groupIndex];
  const item = group?.items[itemIndex];
  if (!item) return;
  const position = direction < 0 ? 'before' : 'after';
  const sibling = group.items[itemIndex + direction];
  if (sibling) return { kind: 'item', item: item.id, section: group.section, anchor: sibling.id, position };
  const neighbor = groups[groupIndex + direction];
  if (!neighbor) return;
  const anchor = direction < 0 ? neighbor.items.at(-1)?.id : neighbor.items[0]?.id;
  return { kind: 'item', item: item.id, section: neighbor.section, anchor, position: direction < 0 ? 'after' : 'before' };
}

function sectionStep(groups: Groups, section: SidebarSection, index: number, direction: Direction): SidebarMove | undefined {
  const neighbor = groups[index + direction];
  if (neighbor) return { kind: 'section', section, anchor: neighbor.section, position: direction < 0 ? 'before' : 'after' };
}

type MovePair = [SidebarMove | undefined, SidebarMove | undefined];
type SubmitMove = (move: SidebarMove, focus?: string) => void;

function OrderRow({ row, label, moves, drag, move, busy }: {
  row: SidebarRow; label: string; moves: MovePair; drag: ReturnType<typeof useSidebarDrag>; move: SubmitMove; busy: boolean;
}) {
  const t = useT();
  const id = sidebarRowId(row);
  return <div className="difm-order-row" data-kind={row.kind} {...drag.target(row)}>
    <span className="difm-order-handle" aria-hidden="true" {...drag.handle(row)}>
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
        <circle cx="6" cy="4" r="1"/><circle cx="10" cy="4" r="1"/>
        <circle cx="6" cy="8" r="1"/><circle cx="10" cy="8" r="1"/>
        <circle cx="6" cy="12" r="1"/><circle cx="10" cy="12" r="1"/>
      </svg>
    </span>
    <span className="difm-order-label">{label}</span>
    {moves.map((input, index) => {
      const direction = index === 0 ? 'up' : 'down';
      const focus = `sidebar-order-${id}-${direction}`;
      return <button type="button" key={direction} id={focus} aria-disabled={busy || !input}
        aria-label={t(index === 0 ? 'Move {name} up' : 'Move {name} down', { name: label })}
        onClick={() => { if (input && !busy) move(input, focus); }}>
        <span aria-hidden="true">{index === 0 ? '↑' : '↓'}</span>
      </button>;
    })}
  </div>;
}

function OrderGroups({ groups, drag, move, busy, itemLabel }: {
  groups: Groups; drag: ReturnType<typeof useSidebarDrag>; move: SubmitMove; busy: boolean; itemLabel: (item: AdminNavItem) => string;
}) {
  const t = useT();
  return groups.map(({ section, label, items }, index) => (
    <div className="difm-order-section" key={section} data-section={section}>
      <OrderRow row={{ kind: 'section', section }} label={t(label)} drag={drag} move={move} busy={busy}
        moves={[sectionStep(groups, section, index, -1), sectionStep(groups, section, index, 1)]} />
      {items.map((item, row) => (
        <OrderRow key={item.id} row={{ kind: 'item', section, item: item.id }} label={itemLabel(item)} drag={drag} move={move} busy={busy}
          moves={[itemStep(groups, index, row, -1), itemStep(groups, index, row, 1)]} />
      ))}
    </div>
  ));
}

export function SidebarOrderEditor({ groups, change, itemLabel }: {
  groups: Groups; change: (request: SidebarRequest) => Promise<boolean>; itemLabel: (item: AdminNavItem) => string;
}) {
  const t = useT();
  const instructions = useRef<HTMLParagraphElement>(null);
  useEffect(() => { instructions.current?.focus(); }, []);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const submit = async (request: SidebarRequest, focus?: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setStatus('');
    const saved = await change(request);
    pending.current = false;
    setBusy(false);
    if (saved) setStatus(request.action === 'reset' ? 'Sidebar order reset.' : 'Sidebar order saved.');
    if (focus) requestAnimationFrame(() => document.getElementById(focus)?.focus());
  };
  const move: SubmitMove = (input, focus) => { void submit({ action: 'move', move: input }, focus); };
  const drag = useSidebarDrag(move);
  return <div className="difm-sidebar-order" id="difm-sidebar-order">
    <p ref={instructions} tabIndex={-1}>{t('Drag a handle or use the arrow buttons. Drop a page on a section heading to move it there.')}</p>
    <button type="button" className="difm-sidebar-order-toggle" disabled={busy} onClick={() => void submit({ action: 'reset' })}>
      {t('Reset sidebar order')}
    </button>
    <span className="difm-order-status" role="status">{status && t(status)}</span>
    <OrderGroups groups={groups} drag={drag} move={move} busy={busy} itemLabel={itemLabel} />
  </div>;
}
