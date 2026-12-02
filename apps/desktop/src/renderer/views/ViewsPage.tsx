import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { PersistedView, ViewSummary, ViewsBridge } from '../../contracts/views.ts';
import { PageHeading } from '../pages/PageLayout.tsx';
import { ViewCanvas } from './ViewCanvas.tsx';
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
  const { view, error, setView } = useView(bridge, id);
  const [editing, edit] = useState(false);
  const [status, report] = useState('');
  const [working, setWorking] = useState(false);
  if (error) return <p role="alert">{t(error)}</p>;
  if (!view) return <p role="status">{t('Loading view…')}</p>;
  const target = { id, revision: view.revision };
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
  return <section className="difm-views-page">
    <a href="#/views">{t('All views')}</a>
    <PageHeading title={view.spec.title} actions={<div className="difm-view-controls">
      <button type="button" className="difm-button" disabled={editing || working} onClick={() => edit(true)}>{t('Edit view')}</button>
      <button type="button" className="difm-button" disabled={editing || working || !view.canUndo} onClick={() =>
        void change(() => bridge.request({ type: 'undo', ...target }))}>{t('Undo edit')}</button>
      <button type="button" className="difm-button" disabled={editing || working} onClick={() =>
        void change(() => pin(view))}>{view.pinned ? t('Unpin') : t('Pin to sidebar')}</button>
    </div>} />
    {status && <p role="alert">{t(status)}</p>}
    {editing ? <ViewEditor view={view} onClose={() => edit(false)} onSave={async (draft, revision) => {
      if (!revision) throw new Error('Reopen the view before saving.');
      setView(await bridge.request({ type: 'edit', id, revision, draft }));
      edit(false);
    }} /> : <ViewCanvas bridge={bridge} view={view} visible />}
  </section>;
}

function ViewList({ bridge, views, error }: { bridge: ViewsBridge; views: ViewSummary[]; error: string }) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  return <section className="difm-views-page">
    <PageHeading title={t('Views')} actions={<button type="button" className="difm-button" disabled={creating} onClick={() => setCreating(true)}>{t('New view')}</button>} />
    {error && <p role="alert">{t(error)}</p>}
    {creating && <ViewEditor onClose={() => setCreating(false)} onSave={async (draft) => {
      const { id } = await bridge.request({ type: 'create', draft });
      setCreating(false);
      location.hash = viewHash(id);
    }} />}
    {views.length ? <ul className="difm-view-list">{views.map(({ id, title, pinned }) => <li key={id}>
      <a href={viewHash(id, pinned)}>{title}</a>{pinned && <span>{t('Pinned')}</span>}
    </li>)}</ul> : !creating && !error && <p>{t('Save a view from chat or create one here.')}</p>}
  </section>;
}

export function ViewsPage({ bridge, saved, pinnedId }: { bridge?: ViewsBridge; saved: ReturnType<typeof useSavedViews>; pinnedId?: string }) {
  const t = useT();
  const routeId = useViewRoute();
  const id = pinnedId ?? routeId;
  if (!bridge) return <p role="status">{t('Views are unavailable.')}</p>;
  return id ? <ViewWorkspace key={id} bridge={bridge} id={id} /> : <ViewList bridge={bridge} {...saved} />;
}
