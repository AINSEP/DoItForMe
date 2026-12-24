import type { MemoryUi } from './memory-ui.js';
import { useState } from 'react';
import { memoryQueryLimit, type MemoryDraft, type MemoryEntry, type MemoryState } from '@difm/memory/model';
import type { ConversationBridge } from '@difm/contracts';
import type { MemoryBridge } from '@difm/contracts';
import { MemoryEditor } from './MemoryEditor.js';
import { MemoryEntries } from './MemoryEntries.js';
import type { MemoryView } from './memory-view.js';
import { memoryRecallUsage } from '../core/memory-i18n.js';
import './memory.css';

function MemoryFilters({ view, ui }: { view: MemoryView; ui: MemoryUi }) {
  const t = ui.useT();
  const { filter, setFilter } = view;
  const select = ({ state }: { state: MemoryState }) => setFilter({ ...filter, state, offset: 0 });
  return <div className="difm-memory-filters">
    <div className="difm-memory-actions" role="group" aria-label={t('Memory status')}>
      <button className="difm-button" type="button" aria-pressed={filter.state === 'accepted'}
        onClick={() => select({ state: 'accepted' })}>{t('Saved')}</button>
      <button className="difm-button" type="button" aria-pressed={filter.state === 'candidate'}
        onClick={() => select({ state: 'candidate' })}>{t('Candidates')}</button>
    </div>
    <input id="memory-search" type="search" aria-label={t('Search memory')} placeholder={t('Search memory')} value={filter.query} maxLength={memoryQueryLimit}
      onChange={(event) => setFilter({ ...filter, query: event.target.value, offset: 0 })} />
  </div>;
}

type EditMode = { entry?: MemoryEntry };

function MemorySummary({ view, ui }: { view: MemoryView; ui: MemoryUi }) {
  const t = ui.useT();
  if (view.summaryError) return <>
    <p role="status">{t(view.summaryError)}</p>
    <button type="button" className="difm-button" onClick={view.retrySummary}>{t('Retry')}</button>
  </>;
  const data = view.summary;
  if (!data) return null;
  if (data.saved + data.pending === 0) return <p className="difm-memory-summary">{t("Say 'Remember I prefer short answers'")}</p>;
  return <div>
    <p className="difm-memory-summary">{t('{saved} saved · {pending} awaiting review', { saved: String(data.saved), pending: String(data.pending) })}</p>
    <p className="difm-memory-meta">{t(memoryRecallUsage, { used: String(data.recall.used), limit: String(data.recall.limit) })}</p>
  </div>;
}

function MemoryWorkspace({ bridge, history, ui }: { bridge: MemoryBridge; history?: ConversationBridge; ui: MemoryUi }) {
  const t = ui.useT();
  const { PageHeading, IconButton } = ui;
  const view = ui.useMemoryView({ bridge });
  const [editor, setEditor] = useState<EditMode>();
  const chats = ui.useChatTitles(history);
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
    <PageHeading title={t('Memory')} showCaption={false}
      actions={!editor && <IconButton className="difm-button is-primary" icon="add-line" label={t('Add memory')} disabled={view.busy}
        onClick={() => openEditor({})} />} />
    {view.error && <p role="alert">{t(view.error)}</p>}
    {editor ? <MemoryEditor ui={ui} chats={chats} entry={editor.entry} busy={view.busy} onSave={(draft) => { void save(draft); }} onCancel={closeEditor} />
      : <><MemorySummary ui={ui} view={view} /><div className="difm-memory-results">
        <MemoryFilters ui={ui} view={view} />
        {view.filter.state === 'candidate' && <p className="difm-memory-meta">{t('Accept a suggestion to make it available to assistants.')}</p>}
        <MemoryEntries ui={ui} chats={chats} view={view} onEdit={openEditor} /></div></>}
  </div>;
}

export default function MemoryPage({ bridge, history, ui }: { bridge?: MemoryBridge; history?: ConversationBridge; ui: MemoryUi }) {
  const t = ui.useT();
  const { EmptyState } = ui;
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in the desktop app to manage memory')} /></div>;
  return <MemoryWorkspace ui={ui} bridge={bridge} history={history} />;
}
