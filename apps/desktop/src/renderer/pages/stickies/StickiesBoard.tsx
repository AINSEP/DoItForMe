import { stickyColor, type StickyNote } from '@difm/notes';
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { StickiesPage } from '../../../contracts/stickies.ts';
import { invoke, readBridge } from '../../bridge.ts';
import { IconButton } from '../../components/IconButton.tsx';
import { WorkspaceConfirmation } from '../../components/WorkspaceDialog.tsx';
import { useNotesRead } from '../notes/shared.ts';
import { EmptyState } from '../PageLayout.tsx';
import { useTaskAction } from '../tasks/task-query.ts';
import { StickyEditor } from './StickyEditor.tsx';
import './stickies.css';

const colors = { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink', gray: 'Gray' } as const;

function StickyActions({ note, native, busy, run, remove }: {
  note: StickyNote; native: boolean; busy: boolean;
  run: ReturnType<typeof useTaskAction>['run']; remove: () => void;
}) {
  const t = useT();
  const toggle = note.pinned ? 'stickies.unpin' : 'stickies.pin';
  return <div className="difm-sticky-controls">
    <label className="difm-sticky-choice">
      <select aria-label={t('Sticky color')} title={t('Sticky color')} value={note.color} disabled={busy}
        onChange={(event) => {
          const color = stickyColor.parse(event.target.value);
          run({ work: async () => { await invoke('stickies.update', { id: note.id, color }); } });
        }}>
        {stickyColor.options.map((color) => <option key={color} value={color}>{t(colors[color])}</option>)}
      </select>
    </label>
    {(native || note.pinned) && <IconButton icon={note.pinned ? 'pushpin-fill' : 'pushpin-line'} aria-pressed={note.pinned}
      label={t(note.pinned ? 'Unpin sticky' : 'Pin sticky to desktop')} disabled={busy}
      onClick={() => run({ work: async () => { await invoke(toggle, { id: note.id }); } })} />}
    <IconButton icon="delete-bin-line" label={t('Move sticky to Trash')} disabled={busy} onClick={remove} />
  </div>;
}

function StickyCard({ note, native, busy, focus, remove }: {
  note: StickyNote; native: boolean; busy: boolean; focus: boolean; remove: () => void;
}) {
  const t = useT();
  const action = useTaskAction();
  const sort = useSortable({ id: note.id, disabled: busy });
  const card = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (focus) {
      card.current?.scrollIntoView({ block: 'nearest' });
      card.current?.querySelector('textarea')?.focus({ preventScroll: true });
    }
  }, [focus]);

  return <li ref={(node) => { card.current = node; sort.setNodeRef(node); }}
    className="difm-card difm-sticky-card" data-color={note.color} data-dragging={sort.isDragging || undefined}
    style={{ transform: CSS.Transform.toString(sort.transform) }}>
    <header className="difm-sticky-card-header">
      <IconButton icon="draggable" label={t('Reorder sticky')} className="difm-icon-button difm-sticky-handle"
        ref={sort.setActivatorNodeRef} {...sort.attributes} {...sort.listeners} aria-roledescription={t('Sortable sticky')} disabled={busy} />
      <StickyActions note={note} native={native} busy={action.busy} run={action.run} remove={remove} />
    </header>
    <StickyEditor note={note} save={(input) => invoke('stickies.update', { id: note.id, ...input })}
      convert={async () => {
        const { id } = await invoke('stickies.to_todo', { id: note.id });
        window.location.hash = (await invoke('task.open', { id })).href;
      }} />
    {action.error && <p role="alert">{t(action.error)}</p>}
  </li>;
}

function StickyGrid({ data, focusId, move, busy, remove }: {
  data: StickiesPage; focusId?: string; move: (id: string, position: number) => void;
  busy: boolean; remove: (note: StickyNote) => void;
}) {
  const t = useT();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = data.items.map(({ id }) => id);
  const dropped = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) {
      const position = ids.indexOf(String(over.id)) + 1;
      if (position) move(String(active.id), position);
    }
  };
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dropped} accessibility={{
    screenReaderInstructions: { draggable: t('Press Space to pick up a sticky, arrow keys to move it, Space to drop it, or Escape to cancel.') },
    announcements: {
      onDragStart: () => t('Sticky picked up.'),
      onDragOver: ({ over }) => over ? t('Position {position}', { position: ids.indexOf(String(over.id)) + 1 }) : undefined,
      onDragEnd: ({ over }) => over ? t('Sticky dropped.') : t('Reorder canceled.'),
      onDragCancel: () => t('Reorder canceled.'),
    },
  }}>
    <SortableContext items={ids} strategy={rectSortingStrategy}>
      <ul className="difm-sticky-grid" aria-label={t('Stickies')}>
        {data.items.map((note) => <StickyCard key={note.id} note={note} native={data.desktopAvailable} busy={busy}
          focus={focusId === note.id} remove={() => remove(note)} />)}
      </ul>
    </SortableContext>
  </DndContext>;
}

function BoardStatus({ error, loading }: { error?: string; loading: boolean }) {
  const t = useT();
  if (error) return <p role="alert">{t(error)}</p>;
  return loading ? <p role="status">{t('Loading stickies…')}</p> : null;
}

export function StickiesBoard({ focusId }: { focusId?: string }) {
  const t = useT();
  const notes = readBridge({ win: window })?.notes;
  const read = useCallback(() => invoke('stickies.list', {}), []);
  const result = useNotesRead({ bridge: notes, read });
  const action = useTaskAction();
  const [selected, setSelected] = useState<StickyNote>();
  const [created, setCreated] = useState<string>();
  return <section className="difm-stickies" aria-label={t('Stickies')}>
    <div className="difm-page-actions">
      <IconButton className="difm-button is-primary" icon="add-line" label={t('New sticky')} disabled={action.busy}
        onClick={() => action.run({ work: async () => { setCreated((await invoke('stickies.create', {})).id); } })} />
    </div>
    {action.error && <p role="alert">{t(action.error)}</p>}
    <BoardStatus error={result?.error} loading={!result} />
    {result?.value && (result.value.items.length ?
      <StickyGrid data={result.value} focusId={created ?? focusId} busy={action.busy} remove={setSelected}
        move={(id, position) => action.run({ work: async () => { await invoke('stickies.move', { id, position }); } })} />
      : <EmptyState title={t('No stickies yet')} hint={t('Add a sticky for something you want to remember.')} />)}
    {selected && <WorkspaceConfirmation title={t('Move sticky to Trash?')} body={<p>{t('You can restore it from Trash.')}</p>}
      confirmLabel={t('Move to Trash')} onCancel={() => setSelected(undefined)} onConfirm={async () => {
        await invoke('stickies.delete', { id: selected.id });
        setSelected(undefined);
      }} />}
  </section>;
}
