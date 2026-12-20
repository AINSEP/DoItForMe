import type { MemoryUi } from './memory-ui.js';
import { useState } from 'react';
import { memoryQueryLimit, type MemoryDraft, type MemoryEntry, type MemoryState } from '@difm/memory/model';
import type { ConversationBridge } from '@difm/contracts';
import type { MemoryBridge } from '@difm/contracts';
import { MemoryEditor } from './MemoryEditor.js';
import { MemoryEntries } from './MemoryEntries.js';
import type { MemoryView } from './memory-view.js';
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
  if (view.summaryError) return <p role="status">{t(view.summaryError)}</p>;
  const data = view.summary;
  if (!data) return null;
  return <details className="difm-memory-summary" open>
    <summary>{t('{saved} saved · {pending} awaiting review', { saved: String(data.saved), pending: String(data.pending) })}</summary>
    <MemoryPreviews data={data} ui={ui} />
    <MemorySummaryLinks view={view} ui={ui} />
  </details>;
}

function MemoryPreviews({ data, ui }: { data: NonNullable<MemoryView['summary']>; ui: MemoryUi }) {
  const t = ui.useT();
  if (data.saved + data.pending === 0) return <p>{t("Say 'Remember I prefer short answers'")}</p>;
  if (!data.previews.length) return null;
  return <ul>{data.previews.map((text, index) => <li key={index}>{text}</li>)}</ul>;
}

function MemorySummaryLinks({ view, ui }: { view: MemoryView; ui: MemoryUi }) {
  const t = ui.useT();
  const show = (state: MemoryState) => {
    view.setFilter({ state, query: '', offset: 0 });
    document.getElementById('memory-results')?.focus();
  };
  return <nav className="difm-memory-actions" aria-label={t('Memory summary links')}>
    <a href="#memory-results" onClick={(event) => { event.preventDefault(); show('accepted'); }}>{t('All saved')}</a>
    <a href="#memory-results" onClick={(event) => { event.preventDefault(); show('candidate'); }}>{t('Candidates')}</a>
    <a href="#memory-search" onClick={(event) => { event.preventDefault(); document.getElementById('memory-search')?.focus(); }}>{t('Search')}</a>
  </nav>;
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
      : <><MemorySummary ui={ui} view={view} /><div id="memory-results" tabIndex={-1}>
        <MemoryFilters ui={ui} view={view} />
        {view.filter.state === 'candidate' && <p className="difm-memory-meta">{t('Accept a suggestion to make it available to assistants.')}</p>}
        <MemoryEntries ui={ui} chats={chats} view={view} onEdit={openEditor} /></div></>}
  </div>;
}

export default function MemoryPage({ bridge, history, ui }: { bridge?: MemoryBridge; history?: ConversationBridge; ui: MemoryUi }) {
  const t = ui.useT();
  const { EmptyState } = ui;
  if (!bridge) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to manage memory')} /></div>;
  return <MemoryWorkspace ui={ui} bridge={bridge} history={history} />;
}
