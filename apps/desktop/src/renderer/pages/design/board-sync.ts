import { CaptureUpdateAction } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, SketchScene } from '@jini-ai/ui/sketch-editor';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DesignBoard, DesignBridge } from '../../../contracts/design.ts';
import { captureScreen } from './capture.ts';
import { boardFiles, reconcile, screenIdOf, type Applied } from './reconcile.ts';
import { isScreenTitle, type Element } from './scene.ts';
import { publishBoardData } from './screen-store.ts';

const isElement = (value: unknown): value is Element =>
  Boolean(value && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string' && typeof (value as { type?: unknown }).type === 'string');

/** The scene Excalidraw opens with: the saved drawing plus every screen and AI mark. Built once per board. */
export function initialScene(board: DesignBoard, applied: Applied): SketchScene {
  publishBoardData(board.screens, board.assets);
  const saved = board.sketch.filter(isElement);
  const { elements } = reconcile(board, saved, applied, new Set(saved.map(({ id }) => id)));
  return { elements, appState: { viewBackgroundColor: '#f3f2ee', gridSize: null }, files: boardFiles(board.assets) };
}

/** Pushes AI changes into the open scene without adding them to the owner's undo history. */
export function useSceneSync(api: ExcalidrawImperativeAPI | null, board: DesignBoard, applied: Applied) {
  useEffect(() => {
    publishBoardData(board.screens, board.assets);
    if (!api) return;
    const files = api.getFiles();
    const missing = board.assets.filter(({ id }) => !(id in files));
    if (missing.length) api.addFiles(Object.values(boardFiles(missing)) as never);
    const current = api.getSceneElementsIncludingDeleted() as unknown as Element[];
    const { elements, changed } = reconcile(board, current, applied);
    if (changed) api.updateScene({ elements: elements as never, captureUpdate: CaptureUpdateAction.NEVER });
  }, [api, board, applied]);
}

function layoutOf(elements: readonly Element[], screenIds: ReadonlySet<string>) {
  const positions = elements.flatMap((element) => {
    const screenId = screenIdOf(element);
    return screenId && !element.isDeleted && screenIds.has(screenId)
      ? [{ screenId, x: Math.round(element.x), y: Math.round(element.y), width: Math.max(40, Math.round(element.width)) }] : [];
  });
  const sketch = elements.filter((element) => !screenIdOf(element) && !isScreenTitle(element))
    .map((element) => JSON.parse(JSON.stringify(element)) as Record<string, unknown>);
  const signature = JSON.stringify(positions) + sketch.map(({ id, version }) => `${String(id)}:${String(version)}`).join();
  return { positions, sketch, signature };
}

/** Debounced save of screen positions and everything else drawn on the board. */
export function useLayoutSaver(bridge: DesignBridge, board: DesignBoard, api: ExcalidrawImperativeAPI | null) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef('');
  const screenIds = useRef(new Set<string>());
  screenIds.current = new Set(board.screens.map(({ id }) => id));
  const [state, setState] = useState({ saving: false, dirty: false, savedAt: 0 });
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (!api) return;
    const { positions, sketch, signature } = layoutOf(api.getSceneElementsIncludingDeleted() as unknown as Element[], screenIds.current);
    if (signature === last.current) { setState((previous) => ({ ...previous, dirty: false })); return; }
    setState((previous) => ({ ...previous, saving: true }));
    try {
      await bridge.request({ type: 'layout-save', boardId: board.id, positions, sketch });
      last.current = signature;
      setState({ saving: false, dirty: false, savedAt: Date.now() });
    } catch { setState((previous) => ({ ...previous, saving: false })); }
  }, [api, board.id, bridge]);
  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    setState((previous) => previous.dirty ? previous : { ...previous, dirty: true });
    timer.current = setTimeout(() => void flush(), 700);
  }, [flush]);
  useEffect(() => () => { clearTimeout(timer.current); }, []);
  return { ...state, flush, schedule };
}

/** Renders fresh thumbnails for screens whose capture is older than their latest revision. */
export function useAutoCapture(bridge: DesignBridge, board: DesignBoard) {
  const busy = useRef(new Set<string>());
  useEffect(() => {
    const assets = new Map(board.assets.map(({ id, dataUrl }) => [id, dataUrl]));
    const stale = board.screens.filter((screen) => screen.thumbnailRevision !== screen.revision && !busy.current.has(`${screen.id}:${screen.revision}`));
    for (const screen of stale) busy.current.add(`${screen.id}:${screen.revision}`);
    void (async () => {
      for (const screen of stale) {
        try {
          const { dataUrl, height } = await captureScreen(screen, assets);
          await bridge.request({ type: 'thumbnail-save', boardId: board.id, screenId: screen.id, revision: screen.revision, dataUrl, height });
        } catch { busy.current.delete(`${screen.id}:${screen.revision}`); }
      }
    })();
  }, [board, bridge]);
}
