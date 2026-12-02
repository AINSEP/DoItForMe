import '@excalidraw/excalidraw/index.css';
import { SketchEditor, type ExcalidrawImperativeAPI } from '@jini-ai/ui/sketch-editor';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesignBoard, DesignBridge } from '../../../contracts/design.ts';
import { initialScene, useAutoCapture, useLayoutSaver, useSceneSync } from './board-sync.ts';
import { designEngine, type EngineHooks } from './engine.tsx';
import type { Applied } from './reconcile.ts';
import { screenIdFromLink } from './scene.ts';

/** Zooms to fit the board when it opens and whenever the assistant adds a screen. */
function useFitOnGrowth(api: ExcalidrawImperativeAPI | null, count: number) {
  const seen = useRef(-1);
  useEffect(() => {
    if (!api) return;
    if (count <= seen.current) { seen.current = count; return; }
    const first = seen.current < 0;
    seen.current = count;
    const timer = setTimeout(() => api.scrollToContent(undefined, { fitToContent: true, viewportZoomFactor: 0.8, animate: !first }), first ? 500 : 250);
    return () => clearTimeout(timer);
  }, [api, count]);
}

function selectedScreens(elements: readonly { id: string; type: string; link?: string | null }[], selected: Readonly<Record<string, boolean>>) {
  return elements.flatMap((element) => {
    const id = element.type === 'embeddable' && selected[element.id] ? screenIdFromLink(element.link) : undefined;
    return id ? [id] : [];
  });
}

/** The Excalidraw board: screens as embeddables, AI marks as drawings, layout saved as the owner moves things. */
export function BoardCanvas({ bridge, board, onSelect }: { bridge: DesignBridge; board: DesignBoard; onSelect: (screenIds: string[]) => void }) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [applied] = useState<Applied>(() => new Map());
  // The scene is the editor's starting point only; later board changes are pushed through the imperative API.
  const [scene] = useState(() => initialScene(board, applied));
  const saver = useLayoutSaver(bridge, board, api);
  const selection = useRef('');
  const hooks = useRef<EngineHooks>({ onApi: () => undefined, onChange: () => undefined });
  hooks.current = {
    onApi: setApi,
    onChange: (elements, appState) => {
      const ids = selectedScreens(elements as never, appState.selectedElementIds);
      const key = ids.join();
      if (key !== selection.current) { selection.current = key; onSelect(ids); }
    },
  };
  const dependencies = useMemo(() => ({ engine: designEngine(hooks) }), []);
  useSceneSync(api, board, applied);
  useFitOnGrowth(api, board.screens.length);
  useAutoCapture(bridge, board);
  const flush = useRef(saver.flush);
  flush.current = saver.flush;
  useEffect(() => () => { void flush.current(); }, []);
  return <div className="difm-design-canvas">
    <SketchEditor scene={scene} fileName={board.id} dependencies={dependencies} saving={saver.saving} dirty={saver.dirty} savedAt={saver.savedAt}
      onSceneChange={saver.schedule} onSave={async () => { await saver.flush(); return true; }} />
  </div>;
}
