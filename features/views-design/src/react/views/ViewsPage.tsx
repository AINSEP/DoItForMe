import { useState, type ComponentType, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { viewHash, type PersistedView, type ViewDraft, type ViewSummary, type ViewTarget, type ViewsBridge } from '@difm/contracts';
import { describeError } from '../../core/errors.ts';
import { TemplateUpgrade } from './TemplateUpgrade.tsx';
import type { Translate } from '../types.ts';

export type ViewsUi = {
  t: Translate;
  commands: {
    create: (draft: ViewDraft) => Promise<PersistedView>;
    edit: (input: ViewTarget & { draft: ViewDraft }) => Promise<PersistedView>;
    save: (target: ViewTarget) => Promise<PersistedView>;
    undo: (target: ViewTarget) => Promise<PersistedView>;
    restore: (target: ViewTarget) => Promise<PersistedView>;
    pin: (input: ViewTarget & { pinned: boolean }) => Promise<PersistedView>;
    download: (target: ViewTarget) => Promise<void>;
    upgrade: React.ComponentProps<typeof TemplateUpgrade>['upgrade'];
  };
  PageHeading: ComponentType<{ title: string; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string; hint: string }>;
  IconButton: ComponentType<{ className: string; icon: string; label: string; disabled: boolean; onClick: () => void }>;
  ViewEditor: ComponentType<{ onClose: () => void; onSave: (draft: ViewDraft) => Promise<void> }>;
  CanvasEditor: ComponentType<{ bridge: ViewsBridge; view: PersistedView; close: () => void; save: (draft: ViewDraft, revision: number) => Promise<void> }>;
  ViewCanvas: ComponentType<{ bridge: ViewsBridge; view: PersistedView; visible: boolean }>;
  useView(bridge: ViewsBridge, id: string, includeTrash: boolean): {
    view?: PersistedView; error: string; setView: Dispatch<SetStateAction<PersistedView | undefined>>;
  };
};

function ViewWorkspace({ bridge, id, ui }: { bridge: ViewsBridge; id: string; ui: ViewsUi }) {
  const { t, PageHeading, CanvasEditor, ViewCanvas, commands } = ui;
  const { view, error, setView } = ui.useView(bridge, id, true);
  const [editing, edit] = useState(() => new URLSearchParams(location.hash.split('?')[1]).has('edit'));
  const [status, report] = useState('');
  const [working, setWorking] = useState(false);
  if (error) return <p role="alert">{t(error)}</p>;
  if (!view) return <p role="status">{t('Loading view…')}</p>;
  const target = { id, revision: view.revision };
  const disabled = editing || working;
  const pin = async (current: PersistedView) => {
    const updated = await commands.pin({ ...target, pinned: !current.pinned });
    location.hash = viewHash(id, updated.pinned);
    return updated;
  };
  const change = async (perform: () => Promise<PersistedView>) => {
    setWorking(true);
    report('');
    try { setView(await perform()); }
    catch (problem) { report(describeError(problem, 'Could not update the view.')); }
    finally { setWorking(false); }
  };
  if (view.trashed) return <TrashedPage ui={ui} view={view} status={status} working={working}
    restore={() => void change(() => commands.restore(target))} />;
  return <section className="difm-views-page">
    <a href="#/custom">{t('All saved pages')}</a>
    <PageHeading title={view.spec.title} actions={<WorkspaceControls t={t} view={view} disabled={disabled} edit={() => edit(true)}
      undo={() => void change(() => commands.undo(target))}
      pin={() => void change(() => pin(view))}
      save={() => void change(() => commands.save(target))}
      download={() => {
        report('');
        void commands.download(target).catch((problem) => report(describeError(problem, 'Could not export the page.')));
      }} />} />
    {status && <p role="alert">{t(status)}</p>}
    {view.template && !editing && <TemplateUpgrade t={t} upgrade={commands.upgrade} view={view} onUpdate={setView} />}
    {editing ? <CanvasEditor bridge={bridge} view={view} close={() => edit(false)} save={async (draft, revision) => {
      setView(await commands.edit({ id, revision, draft }));
      edit(false);
    }} /> : <ViewCanvas bridge={bridge} view={view} visible />}
  </section>;
}

function TrashedPage({ view, status, working, restore, ui }: { view: PersistedView; status: string; working: boolean; restore: () => void; ui: ViewsUi }) {
  const { t, PageHeading } = ui;
  return <section className="difm-views-page">
    <PageHeading title={view.spec.title} />
    <p>{t('This page is in Trash.')}</p>
    <button className="difm-button" type="button" disabled={working} onClick={restore}>{t('Restore page')}</button>
    {status && <p role="alert">{t(status)}</p>}
  </section>;
}

function WorkspaceControls({ t, view, disabled, edit, undo, pin, save, download }: { t: Translate;
  view: PersistedView; disabled: boolean; edit: () => void; undo: () => void; pin: () => void; save: () => void; download: () => void;
}) {
  return <div className="difm-view-controls">
    <button type="button" className="difm-button" disabled={disabled} onClick={edit}>{t('Edit canvas')}</button>
    <button type="button" className="difm-button" disabled={disabled || !view.canUndo} onClick={undo}>{t('Undo edit')}</button>
    <button type="button" className="difm-button" disabled={disabled} onClick={pin}>{view.pinned ? t('Unpin') : t('Pin to Custom')}</button>
    {!view.saved && <button type="button" className="difm-button" disabled={disabled} onClick={save}>{t('Save to Views')}</button>}
    <button type="button" className="difm-button" disabled={disabled || !view.saved} onClick={download}>{t('Export JSON')}</button>
  </div>;
}

function ViewList({ views, error, ui }: { views: ViewSummary[]; error: string; ui: ViewsUi }) {
  const { t, PageHeading, IconButton, EmptyState, ViewEditor, commands } = ui;
  const [creating, setCreating] = useState(false);
  return <section className="difm-views-page">
    <PageHeading title={t('Views')} actions={<IconButton className="difm-button is-primary" icon="add-line" label={t('New view')} disabled={creating} onClick={() => setCreating(true)} />} />
    {error && <p role="alert">{t(error)}</p>}
    {creating && <ViewEditor onClose={() => setCreating(false)} onSave={async (draft) => {
      const { id } = await commands.create(draft);
      setCreating(false);
      location.hash = viewHash(id);
    }} />}
    {views.length ? <ul className="difm-view-list">{views.map(({ id, title, pinned }) => <li key={id}>
      <a href={viewHash(id, pinned)}>{title}</a>{pinned && <span>{t('Pinned')}</span>}
    </li>)}</ul> : !creating && !error && <EmptyState title={t('No views yet')} hint={t('Save a view from chat or create one here.')} />}
  </section>;
}

export function ViewsPage({ bridge, saved, id, ui }: {
  bridge?: ViewsBridge; saved: { views: ViewSummary[]; error: string }; id?: string; ui: ViewsUi;
}) {
  if (!bridge) return <p role="status">{ui.t('Views are unavailable.')}</p>;
  return id ? <ViewWorkspace ui={ui} key={id} bridge={bridge} id={id} /> : <ViewList ui={ui} {...saved} />;
}
