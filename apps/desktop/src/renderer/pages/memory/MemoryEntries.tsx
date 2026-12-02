import { useState } from 'react';
import { memoryPageSize, type MemoryEntry } from '@difm/memory/model';
import type { MemoryMutation } from '../../../contracts/memory.ts';
import { EmptyState } from '../PageLayout.tsx';
import { kindLabels, type MemoryChats } from './MemoryEditor.tsx';
import type { MemoryView } from './memory-view.ts';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

type EntryActions = { entry: MemoryEntry; busy: boolean; onEdit: (input: { entry: MemoryEntry }) => void; onMutate: (input: MemoryMutation) => void };

function MemoryActions({ entry, busy, onEdit, onMutate }: EntryActions) {
  const { id } = entry;
  const [confirming, setConfirming] = useState(false);
  if (entry.state === 'candidate') return <div className="difm-memory-actions">
    <button className="difm-button is-primary" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'decide', id, accept: true })}>Accept</button>
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onEdit({ entry })}>Edit or change scope</button>
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'decide', id, accept: false })}>Forget</button>
  </div>;
  if (confirming) return <div className="difm-memory-actions">
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'delete', id })}>Confirm move to Trash</button>
    <button className="difm-button" type="button" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
  </div>;
  return <div className="difm-memory-actions">
    <button className="difm-button" type="button" disabled={busy} onClick={() => onEdit({ entry })}>Edit</button>
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'pin', id, pinned: !entry.pinned })}>{entry.pinned ? 'Unpin' : 'Pin'}</button>
    <button className="difm-button" type="button" disabled={busy} onClick={() => setConfirming(true)}>Move to Trash</button>
  </div>;
}

function MemoryItem({ entry, chats, ...actions }: EntryActions & { chats: MemoryChats }) {
  const created = date.format(entry.createdAt);
  const chat = chats.find(({ id }) => id === entry.conversationId);
  const scope = entry.conversationId ? chat ? chat.title ?? 'Untitled chat' : 'Unavailable chat' : 'All runs';
  return <li className="difm-card difm-memory-item">
    <p className="difm-memory-meta">{kindLabels[entry.kind]}{entry.pinned && ' · Pinned'} · {entry.source === 'user' ? 'Added by you' : 'Proposed by assistant'}</p>
    <p className="difm-memory-meta">Scope · {scope}</p>
    <p className="difm-memory-text">{entry.text}</p>
    <p className="difm-memory-meta">Created {created}{entry.usedAt !== null && ` · Last used ${date.format(entry.usedAt)}`}</p>
    <MemoryActions entry={entry} {...actions} />
  </li>;
}

export function MemoryEntries({ view, onEdit, chats }: { view: MemoryView; onEdit: EntryActions['onEdit']; chats: MemoryChats }) {
  if (view.readError) return <p role="alert">{view.readError}</p>;
  if (!view.data) return <p role="status">Loading memory…</p>;
  const { entries, nextOffset } = view.data;
  const { filter, setFilter } = view;
  const prev = filter.offset > 0;
  const page = ({ offset }: { offset: number }) => setFilter({ ...filter, offset });
  return <>
    {entries.length ? <ul className="difm-card-list">
      {entries.map((entry) => <MemoryItem key={entry.id} entry={entry} chats={chats} busy={view.busy}
        onEdit={onEdit} onMutate={(input) => { void view.mutate({ input }); }} />)}
    </ul> : <div className="difm-card"><EmptyState title={filter.query ? 'No matching entries' :
      filter.state === 'candidate' ? 'No candidates to review' : 'No saved memory here'} /></div>}
    {(prev || nextOffset !== null) && <nav aria-label="Memory results" className="difm-memory-actions">
      <button className="difm-button" type="button" disabled={!prev || view.busy}
        onClick={() => page({ offset: Math.max(0, filter.offset - memoryPageSize) })}>Previous</button>
      <button className="difm-button" type="button" disabled={nextOffset === null || view.busy}
        onClick={() => { if (nextOffset !== null) page({ offset: nextOffset }); }}>Next</button>
    </nav>}
  </>;
}
