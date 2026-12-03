import { CaptureUpdateAction, viewportCoordsToSceneCoords } from '@excalidraw/excalidraw';
import type { AppState, ExcalidrawImperativeAPI } from '@jini-ai/ui/sketch-editor';
import { useEffect, useRef, type RefObject } from 'react';
import { screenIdOf } from './scene.ts';

/** Tools the owner keeps while the board is AI-driven: look around and pick screens, never draw. */
const viewTools = new Set(['selection', 'hand', 'laser']);

/** Puts the selection tool back when a shortcut picks a drawing tool while hand editing is off. */
export function keepViewTool(api: ExcalidrawImperativeAPI | null, appState: AppState, editing: boolean) {
  if (!api || editing || viewTools.has(appState.activeTool.type)) return;
  setTimeout(() => api.setActiveTool({ type: 'selection' }), 0);
}

/**
 * Clears the link of screens Excalidraw has already validated, so it draws no "open link" icon over them.
 * Excalidraw validates embeddables before it calls onChange, and keeps the result per element id.
 */
export function clearScreenLinks(api: ExcalidrawImperativeAPI | null, elements: readonly { id: string; type: string; link?: string | null; customData?: Record<string, unknown> }[]) {
  if (!api || !elements.some((element) => element.link && screenIdOf(element))) return;
  setTimeout(() => {
    const current = api.getSceneElementsIncludingDeleted();
    if (!current.some((element) => element.link && screenIdOf(element))) return;
    api.updateScene({
      elements: current.map((element) => element.link && screenIdOf(element) ? { ...element, link: null, version: element.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) } : element),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
  }, 0);
}

const firstImage = (files: FileList | undefined | null) => [...files ?? []].find((file) => file.type.startsWith('image/'));

function guard(event: Event) { event.preventDefault(); event.stopPropagation(); }

export type ImageDrop = (file: File, position?: { x: number; y: number }) => void;

/** Board coordinates under the pointer, so a dropped image lands where the owner let go of it. */
export function dropPoint(api: ExcalidrawImperativeAPI | null, event: { clientX: number; clientY: number }) {
  if (!api) return undefined;
  const { x, y } = viewportCoordsToSceneCoords(event, api.getAppState());
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Routes dropped and pasted images to the board's own image placement (Excalidraw's copies would not be saved),
 * and, while hand editing is off, stops double-clicks from starting a text box.
 */
export function useCanvasGuards(root: RefObject<HTMLElement | null>, api: ExcalidrawImperativeAPI | null, editing: boolean, onImage: ImageDrop) {
  const latest = useRef({ api, editing, onImage });
  latest.current = { api, editing, onImage };
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const onDrop = (event: DragEvent) => {
      const file = firstImage(event.dataTransfer?.files);
      if (file) { guard(event); latest.current.onImage(file, dropPoint(latest.current.api, event)); }
    };
    const onPaste = (event: ClipboardEvent) => {
      const file = firstImage(event.clipboardData?.files);
      if (file) { guard(event); latest.current.onImage(file); }
    };
    const onDoubleClick = (event: MouseEvent) => { if (!latest.current.editing) guard(event); };
    element.addEventListener('drop', onDrop, true);
    element.addEventListener('paste', onPaste, true);
    element.addEventListener('dblclick', onDoubleClick, true);
    return () => {
      element.removeEventListener('drop', onDrop, true);
      element.removeEventListener('paste', onPaste, true);
      element.removeEventListener('dblclick', onDoubleClick, true);
    };
  }, [root]);
}
