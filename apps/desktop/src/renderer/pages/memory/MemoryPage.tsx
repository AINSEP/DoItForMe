import { useEffect, useState } from 'react';
import { memoryQueryLimit, type MemoryDraft, type MemoryEntry, type MemoryState } from '@difm/memory/model';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import type { MemoryBridge } from '../../../contracts/memory.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { MemoryEditor } from './MemoryEditor.tsx';
import { MemoryEntries } from './MemoryEntries.tsx';
import { useMemoryView, type MemoryView } from './memory-view.ts';
import './memory.css';

function MemoryFilters({ view }: { view: MemoryView }) {
  const { filter, setFilter } = view;
  const select = ({ state }: { state: MemoryState }) => setFilter({ ...filter, state, offset: 0 });
  return <div className="difm-memory-filters">
    <div className="difm-memory-actions" role="group" aria-label="Memory status">
      <button className="difm-button" type="button" aria-pressed={filter.state === 'accepted'}
        onClick={() => select({ state: 'accepted' })}>Saved</button>
      <button className="difm-button" type="button" aria-pressed={filter.state === 'candidate'}
        onClick={() => select({ state: 'candidate' })}>Candidates</button>
    </div>
    <label>Search memory
      <input type="search" value={filter.query} maxLength={memoryQueryLimit}
        onChange={(event) => setFilter({ ...filter, query: event.target.value, offset: 0 })} />
    </label>
  </div>;
}

type EditMode = { entry?: MemoryEntry };

function MemoryWorkspace({ bridge, history }: { bridge: MemoryBridge; history?: ConversationBridge }) {
  const view = useMemoryView({ bridge });
  const [editor, setEditor] = useState<EditMode>();
  const [chats, setChats] = useState<Awaited<ReturnType<ConversationBridge['list']>>>([]);
  useEffect(() => {
    let current = true;
    void history?.list().then((value) => { if (current) setChats(value); }).catch(() => {});
    return () => { current = false; };
  }, [history]);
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
    <PageHeading title="Memory" description="Accepted entries are available to assistant engines within their scope."
      actions={!editor && <button type="button" className="difm-button is-primary" disabled={view.busy}
        onClick={() => openEditor({})}>Add memory</button>} />
    {view.error && <p role="alert">{view.error}</p>}
    {editor ? <MemoryEditor chats={chats} entry={editor.entry} busy={view.busy} onSave={(draft) => { void save(draft); }} onCancel={closeEditor} />
      : <><MemoryFilters view={view} />
        {view.filter.state === 'candidate' && <p className="difm-memory-meta">Accept a suggestion to make it available to assistants.</p>}
        <MemoryEntries chats={chats} view={view} onEdit={openEditor} /></>}
  </div>;
}

export default function MemoryPage({ bridge, history }: { bridge?: MemoryBridge; history?: ConversationBridge }) {
  if (!bridge) return <div className="difm-card"><EmptyState title="Open Do It For Me in Electron to manage memory" /></div>;
  return <MemoryWorkspace bridge={bridge} history={history} />;
}
