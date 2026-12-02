import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import { memoryQueryLimit, type MemoryDraft, type MemoryEntry, type MemoryState } from '@difm/memory/model';
import type { MemoryBridge } from '../../../contracts/memory.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { MemoryEditor } from './MemoryEditor.tsx';
import { MemoryEntries } from './MemoryEntries.tsx';
import { useMemoryView, type MemoryView } from './memory-view.ts';
import './memory.css';

function MemoryFilters({ view }: { view: MemoryView }) {
  const t = useT();
  const { filter, setFilter } = view;
  const select = ({ state }: { state: MemoryState }) => setFilter({ ...filter, state, offset: 0 });
  return <div className="difm-memory-filters">
    <div className="difm-memory-actions" role="group" aria-label={t('Memory status')}>
      <button className="difm-button" type="button" aria-pressed={filter.state === 'accepted'}
        onClick={() => select({ state: 'accepted' })}>{t('Saved')}</button>
      <button className="difm-button" type="button" aria-pressed={filter.state === 'candidate'}
        onClick={() => select({ state: 'candidate' })}>{t('Candidates')}</button>
    </div>
    <label>{t('Search memory')}
      <input type="search" value={filter.query} maxLength={memoryQueryLimit}
        onChange={(event) => setFilter({ ...filter, query: event.target.value, offset: 0 })} />
    </label>
  </div>;
}

type EditMode = { entry?: MemoryEntry };

function MemoryWorkspace({ bridge }: { bridge: MemoryBridge }) {
  const t = useT();
  const view = useMemoryView({ bridge });
  const [editor, setEditor] = useState<EditMode>();
  const openEditor = (value: EditMode) => { view.clearError(); setEditor(value); };
  const closeEditor = () => { view.clearError(); setEditor(undefined); };
  const save = async (draft: MemoryDraft) => {
    const id = editor?.entry?.id;
    const success = await view.mutate({ input: id ? { action: 'edit', id, ...draft } : { action: 'create', ...draft } });
    if (success) {
      if (!id) view.setFilter({ state: 'accepted', query: '', offset: 0 });
      closeEditor();
    }
  };
  return <div className="difm-page difm-memory-page">
    <PageHeading title={t('Memory')} description={t('Saved entries can be recalled in chats across assistant engines.')}
      actions={!editor && <button type="button" className="difm-button is-primary" disabled={view.busy}
        onClick={() => openEditor({})}>{t('Add memory')}</button>} />
    {view.error && <p role="alert">{t(view.error)}</p>}
    {editor ? <MemoryEditor entry={editor.entry} busy={view.busy} onSave={(draft) => { void save(draft); }} onCancel={closeEditor} />
      : <><MemoryFilters view={view} />
        {view.filter.state === 'candidate' && <p className="difm-memory-meta">{t('Accept a suggestion to make it available to assistants.')}</p>}
        <MemoryEntries view={view} onEdit={openEditor} /></>}
  </div>;
}

export default function MemoryPage({ bridge }: { bridge?: MemoryBridge }) {
  const t = useT();
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to manage memory')} /></div>;
  return <MemoryWorkspace bridge={bridge} />;
}
