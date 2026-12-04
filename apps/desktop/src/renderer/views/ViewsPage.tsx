import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { PluginPageEntry } from '../../contracts/plugin-ui.ts';
import type { PersistedView, ViewSummary, ViewsBridge } from '../../contracts/views.ts';
import { IconButton } from '../components/IconButton.tsx';
import { EmptyState, PageHeading } from '../pages/PageLayout.tsx';
import { CanvasEditor } from './CanvasEditor.tsx';
import { downloadPage } from './PageTransfer.tsx';
import { ViewCanvas } from './ViewCanvas.tsx';
import { TemplateUpgrade } from './TemplateUpgrade.tsx';
import { ViewEditor } from './ViewEditor.tsx';
import { describeError, useView } from './live-data.ts';
import { currentViewId, viewHash } from './routes.ts';
import './views.css';

export function useSavedViews(bridge?: ViewsBridge) {
  const [views, setViews] = useState<ViewSummary[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!bridge) return;
    let sequence = 0;
    let active = true;
    const read = () => {
      const request = ++sequence;
      void bridge.request({ type: 'list' }).then((items) => {
        if (active && request === sequence) { setViews(items); setError(''); }
      }).catch((problem: unknown) => {
        if (active && request === sequence) setError(describeError(problem, 'Could not load saved views.'));
      });
    };
    const off = bridge.onChanged({ listener: read });
    const reconnected = () => { if (!document.hidden) read(); };
    document.addEventListener('visibilitychange', reconnected);
    read();
    return () => { active = false; off(); document.removeEventListener('visibilitychange', reconnected); };
  }, [bridge]);
  return { views, error };
}

export function usePluginPages(bridge?: ViewsBridge) {
  const [pages, setPages] = useState<PluginPageEntry[]>([]);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    let sequence = 0;
    const read = () => {
      const request = ++sequence;
      void bridge.request({ type: 'pluginPages' }).then((entries) => {
        if (active && request === sequence) setPages(entries);
      }).catch(() => { if (active && request === sequence) setPages([]); });
    };
    const off = bridge.onChanged({ listener: read });
    read();
    return () => { active = false; off(); };
  }, [bridge]);
  return pages;
}

function useViewRoute() {
  const [id, setId] = useState(currentViewId);
  useEffect(() => {
    const onChange = () => setId(currentViewId());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return id;
}

function ViewWorkspace({ bridge, id }: { bridge: ViewsBridge; id: string }) {
  const t = useT();
  const { view, error, setView } = useView(bridge, id, true);
  const [editing, edit] = useState(() => new URLSearchParams(location.hash.split('?')[1]).has('edit'));
  const [status, report] = useState('');
  const [working, setWorking] = useState(false);
  if (error) return <p role="alert">{t(error)}</p>;
  if (!view) return <p role="status">{t('Loading view…')}</p>;
  const target = { id, revision: view.revision };
  const disabled = editing || working;
  const pin = async (current: PersistedView) => {
    const updated = await bridge.request({ type: 'pin', ...target, pinned: !current.pinned });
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
  if (view.trashed) return <TrashedPage view={view} status={status} working={working}
    restore={() => void change(() => bridge.request({ type: 'trash', ...target, trashed: false }))} />;
  return <section className="difm-views-page">
    <a href="#/custom">{t('All saved pages')}</a>
    <PageHeading title={view.spec.title} actions={<WorkspaceControls view={view} disabled={disabled} edit={() => edit(true)}
      undo={() => void change(() => bridge.request({ type: 'undo', ...target }))}
      pin={() => void change(() => pin(view))}
      save={() => void change(() => bridge.request({ type: 'save', ...target }))}
      download={() => {
        report('');
        void downloadPage(bridge, target).catch((problem) => report(describeError(problem, 'Could not export the page.')));
      }} />} />
    {status && <p role="alert">{t(status)}</p>}
    {view.template && !editing && <TemplateUpgrade bridge={bridge} view={view} onUpdate={setView} />}
    {editing ? <CanvasEditor bridge={bridge} view={view} close={() => edit(false)} save={async (draft, revision) => {
      setView(await bridge.request({ type: 'edit', id, revision, draft }));
      edit(false);
    }} /> : <ViewCanvas bridge={bridge} view={view} visible />}
  </section>;
}

function TrashedPage({ view, status, working, restore }: { view: PersistedView; status: string; working: boolean; restore: () => void }) {
  const t = useT();
  return <section className="difm-views-page">
    <PageHeading title={view.spec.title} />
    <p>{t('This page is in Trash.')}</p>
    <button className="difm-button" type="button" disabled={working} onClick={restore}>{t('Restore page')}</button>
    {status && <p role="alert">{t(status)}</p>}
  </section>;
}

function WorkspaceControls({ view, disabled, edit, undo, pin, save, download }: {
  view: PersistedView; disabled: boolean; edit: () => void; undo: () => void; pin: () => void; save: () => void; download: () => void;
}) {
  const t = useT();
  return <div className="difm-view-controls">
    <button type="button" className="difm-button" disabled={disabled} onClick={edit}>{t('Edit canvas')}</button>
    <button type="button" className="difm-button" disabled={disabled || !view.canUndo} onClick={undo}>{t('Undo edit')}</button>
    <button type="button" className="difm-button" disabled={disabled} onClick={pin}>{view.pinned ? t('Unpin') : t('Pin to Custom')}</button>
    {!view.saved && <button type="button" className="difm-button" disabled={disabled} onClick={save}>{t('Save to Views')}</button>}
    <button type="button" className="difm-button" disabled={disabled || !view.saved} onClick={download}>{t('Export JSON')}</button>
  </div>;
}

function ViewList({ bridge, views, error }: { bridge: ViewsBridge; views: ViewSummary[]; error: string }) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  return <section className="difm-views-page">
    <PageHeading title={t('Views')} actions={<IconButton className="difm-button is-primary" icon="add-line" label={t('New view')} disabled={creating} onClick={() => setCreating(true)} />} />
    {error && <p role="alert">{t(error)}</p>}
    {creating && <ViewEditor onClose={() => setCreating(false)} onSave={async (draft) => {
      const { id } = await bridge.request({ type: 'create', draft });
      setCreating(false);
      location.hash = viewHash(id);
    }} />}
    {views.length ? <ul className="difm-view-list">{views.map(({ id, title, pinned }) => <li key={id}>
      <a href={viewHash(id, pinned)}>{title}</a>{pinned && <span>{t('Pinned')}</span>}
    </li>)}</ul> : !creating && !error && <EmptyState title={t('No views yet')} hint={t('Save a view from chat or create one here.')} />}
  </section>;
}

export function ViewsPage({ bridge, saved, pinnedId }: { bridge?: ViewsBridge; saved: ReturnType<typeof useSavedViews>; pinnedId?: string }) {
  const t = useT();
  const routeId = useViewRoute();
  const id = pinnedId ?? routeId;
  if (!bridge) return <p role="status">{t('Views are unavailable.')}</p>;
  return id ? <ViewWorkspace key={id} bridge={bridge} id={id} /> : <ViewList bridge={bridge} {...saved} />;
}
