import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod/v3';
import { editableViewComponentId, type PersistedView, type ViewsBridge } from '../../contracts/views.ts';
import { readBridge } from '../bridge.ts';
import { ViewCanvas } from './ViewCanvas.tsx';
import { describeError, useView } from './live-data.ts';
import { viewHash } from './routes.ts';
import './views.css';

function useVisible() {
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

function ChatViewControls({ bridge, view }: { bridge: ViewsBridge; view: PersistedView }) {
  const t = useT();
  const [status, report] = useState('');
  const [working, setWorking] = useState(false);
  const target = { id: view.id, revision: view.revision };
  const apply = async (type: 'save' | 'undo' | 'pin') => {
    setWorking(true);
    report('');
    try {
      if (type === 'pin') await bridge.request({ type, ...target, pinned: true });
      else await bridge.request({ type, ...target });
    } catch (error) { report(describeError(error, 'Could not update this view.')); }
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

function ChatView({ viewId, title, preview = false }: { viewId: string; title: string; preview?: boolean }) {
  const t = useT();
  const bridge = readBridge({ win: window })?.views;
  const { view, error } = useView(bridge, viewId);
  const { element, visible } = useVisible();
  return <section className="difm-data-view difm-chat-view" ref={element}>
    <h3>{view?.spec.title ?? title}</h3>
    {view && bridge ? <>
      <ViewCanvas view={view} bridge={bridge} visible={visible} context="chat" preview={preview} />
      <ChatViewControls view={view} bridge={bridge} />
    </> : <p role="status">{error ? t(error) : (bridge ? t('Opening view…') : t('Views are unavailable.'))}</p>}
  </section>;
}

const propsSchema = z.object({ viewId: z.string().uuid(), title: z.string(), preview: z.boolean().optional() });
export const chatViewEntry = {
  id: editableViewComponentId, provider: 'desktop', capabilities: ['editable views'], propsSchema,
  Component: (props: Record<string, unknown>) => <ChatView {...propsSchema.parse(props)} />,
};
