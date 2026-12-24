import { operationError } from '@difm/contracts';
import { viewHash } from '@difm/contracts';
import type { ComponentType } from 'react';
import type { Translate } from '../types.ts';
import type { useView } from './live-data.ts';
import { useEffect, useRef, useState } from 'react';
import { type PersistedView, type ViewsBridge } from '@difm/contracts';

export function useVisible() {
  const element = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const view = element.current;
    if (!view) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? false));
    observer.observe(view);
    return () => observer.disconnect();
  }, []);
  return { element, visible };
}

type ChatViewUi = {
  t: Translate;
  save(target: { id: string; revision: number }): Promise<unknown>;
  undo(target: { id: string; revision: number }): Promise<unknown>;
  pin(target: { id: string; revision: number; pinned: boolean }): Promise<unknown>;
  useView(bridge: ViewsBridge | undefined, id: string): ReturnType<typeof useView>;
  useVisible: typeof useVisible;
  ViewCanvas: ComponentType<{ view: PersistedView; bridge: ViewsBridge; visible: boolean; context: 'chat'; preview: boolean }>;
};

function ChatViewControls({ ui, view }: { ui: ChatViewUi; view: PersistedView }) {
  const { t } = ui;
  const [status, report] = useState('');
  const [working, setWorking] = useState(false);
  const target = { id: view.id, revision: view.revision };
  const apply = async (type: 'save' | 'undo' | 'pin') => {
    setWorking(true);
    report('');
    try {
      if (type === 'pin') await ui.pin({ ...target, pinned: true });
      else await ui[type](target);
    } catch (error) { report(operationError({ error, fallback: 'Could not update this view.' })); }
    finally { setWorking(false); }
  };
  return <>
    <div className="difm-view-controls">
      {view.saved ? <a className="difm-button" href={viewHash(view.id, view.pinned)}>{t('Open view')}</a>
        : <button className="difm-button" type="button" disabled={working} onClick={() => void apply('save')}>{t('Save view')}</button>}
      <a className="difm-button" href={`${viewHash(view.id, view.pinned)}${view.pinned ? '?' : '&'}edit=1`}>{t('Open canvas editor')}</a>
      {!view.pinned && <button className="difm-button" type="button" disabled={working} onClick={() => void apply('pin')}>{t('Pin to Custom')}</button>}
      {view.canUndo && <button className="difm-button" type="button" disabled={working} onClick={() => void apply('undo')}>{t('Undo edit')}</button>}
    </div>
    {status && <p role="alert">{t(status)}</p>}
  </>;
}

export function ChatView({ viewId, title, preview = false, bridge, ui }: {
  viewId: string; title: string; preview?: boolean; bridge?: ViewsBridge; ui: ChatViewUi;
}) {
  const { t, ViewCanvas } = ui;
  const { view, error, retry } = ui.useView(bridge, viewId);
  const { element, visible } = ui.useVisible();
  return <section className="difm-data-view difm-chat-view" ref={element}>
    <h3>{view?.spec.title ?? title}</h3>
    {view && bridge ? <>
      <ViewCanvas view={view} bridge={bridge} visible={visible} context="chat" preview={preview} />
      <ChatViewControls view={view} ui={ui} />
    </> : <><p role="status">{error ? t(error) : (bridge ? t('Opening view…') : t('Views are unavailable.'))}</p>
      {error && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}</>}
  </section>;
}
