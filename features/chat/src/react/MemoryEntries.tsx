import type { MemoryUi } from './memory-ui.js';
import { useState } from 'react';
import { memoryPageSize, type MemoryEntry } from '@difm/memory/model';
import type { MemoryMutation } from '@difm/contracts';
import { kindLabels, type MemoryChats } from './MemoryEditor.js';
import type { MemoryView } from './memory-view.js';

const timestamp = { dateStyle: 'medium', timeStyle: 'short' } as const;

type EntryActions = { ui: MemoryUi; entry: MemoryEntry; busy: boolean; onEdit: (input: { entry: MemoryEntry }) => void; onMutate: (input: MemoryMutation) => void };

function MemoryActions({ ui, entry, busy, onEdit, onMutate }: EntryActions) {
  const t = ui.useT();
  const { id } = entry;
  const [confirming, setConfirming] = useState(false);
  if (entry.state === 'candidate') return <div className="difm-memory-actions">
    <button className="difm-button is-primary" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'decide', id, accept: true })}>{t('Accept')}</button>
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onEdit({ entry })}>{t('Edit or change scope')}</button>
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'decide', id, accept: false })}>{t('Forget')}</button>
  </div>;
  if (confirming) return <div className="difm-memory-actions">
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'delete', id })}>{t('Confirm move to Trash')}</button>
    <button className="difm-button" type="button" disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel')}</button>
  </div>;
  return <div className="difm-memory-actions">
    <button className="difm-button" type="button" disabled={busy} onClick={() => onEdit({ entry })}>{t('Edit')}</button>
    <button className="difm-button" type="button" disabled={busy}
      onClick={() => onMutate({ action: 'pin', id, pinned: !entry.pinned })}>{entry.pinned ? t('Unpin') : t('Pin')}</button>
    <button className="difm-button" type="button" disabled={busy} onClick={() => setConfirming(true)}>{t('Move to Trash')}</button>
  </div>;
}

function MemoryItem({ entry, chats, ui, ...actions }: EntryActions & { chats: MemoryChats }) {
  const { t, date } = ui.useFormats();
  const created = date(entry.createdAt, timestamp);
  const chat = chats.find(({ id }) => id === entry.conversationId);
  const scope = chat ? chat.title ?? t('Untitled chat') : t('Unavailable chat');
  return <li className="difm-card difm-memory-item">
    <p className="difm-memory-meta">{t(kindLabels[entry.kind])}{entry.pinned && t(' · Pinned')} · {entry.source === 'user' ? t('Added by you') : t('Proposed by assistant')}</p>
    {entry.conversationId && <p className="difm-memory-meta">{t('Scope ·')} {scope}</p>}
    <p className="difm-memory-text">{entry.text}</p>
    <p className="difm-memory-meta">{t('Created {date}', { date: created })}{entry.usedAt !== null && <> · {t('Last used {date}', { date: date(entry.usedAt, timestamp) })}</>}</p>
    <MemoryActions ui={ui} entry={entry} {...actions} />
  </li>;
}

export function MemoryEntries({ view, onEdit, chats, ui }: { ui: MemoryUi; view: MemoryView; onEdit: EntryActions['onEdit']; chats: MemoryChats }) {
  const t = ui.useT();
  const { EmptyState } = ui;
  // A new filter object reads the same page again.
  if (view.readError) return <>
    <p role="alert">{t(view.readError)}</p>
    <button type="button" className="difm-button" onClick={() => view.setFilter({ ...view.filter })}>{t('Retry')}</button>
  </>;
  if (!view.data) return <p role="status">{t('Loading memory…')}</p>;
  const { entries, nextOffset } = view.data;
  const { filter, setFilter } = view;
  const prev = filter.offset > 0;
  const page = ({ offset }: { offset: number }) => setFilter({ ...filter, offset });
  return <>
    {entries.length ? <ul className="difm-card-list">
      {entries.map((entry) => <MemoryItem ui={ui} key={entry.id} entry={entry} chats={chats} busy={view.busy}
        onEdit={onEdit} onMutate={(input) => { void view.mutate({ input }); }} />)}
    </ul> : <div className="difm-card"><EmptyState title={filter.query ? t('No matching entries') :
      filter.state === 'candidate' ? t('No candidates to review') : t('No saved memory here')} /></div>}
    {(prev || nextOffset !== null) && <nav aria-label={t('Memory results')} className="difm-memory-actions">
      <button className="difm-button" type="button" disabled={!prev || view.busy}
        onClick={() => page({ offset: Math.max(0, filter.offset - memoryPageSize) })}>{t('Previous')}</button>
      <button className="difm-button" type="button" disabled={nextOffset === null || view.busy}
        onClick={() => { if (nextOffset !== null) page({ offset: nextOffset }); }}>{t('Next')}</button>
    </nav>}
  </>;
}
