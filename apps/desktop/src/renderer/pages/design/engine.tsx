import { realSketchEditorEngine, type AppState, type ExcalidrawImperativeAPI, type ExcalidrawProps, type SketchEditorEnginePort } from '@jini-ai/ui/sketch-editor';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import { screenIdFromLink, screenIdOf } from './scene.ts';
import { ScreenFrame } from './ScreenFrame.tsx';

export type EngineHooks = {
  onApi: (api: ExcalidrawImperativeAPI) => void;
  onChange: (elements: readonly ExcalidrawElement[], appState: AppState) => void;
};

/** Only board screens may be embedded; every other link is refused. */
const isScreenLink = (link: string) => Boolean(screenIdFromLink(link));

/**
 * Jini's SketchEditor with an Excalidraw engine that shows screens as embeddables and reports the
 * imperative API and scene changes to the board. `hooks` is read through a ref so the component stays stable.
 * Excalidraw's own image tool is off: its files would not be saved with the board, so images come in through
 * the board's Add image (and drops and pastes, which the canvas routes there).
 */
export function designEngine(hooks: { current: EngineHooks }): SketchEditorEnginePort {
  const Base = realSketchEditorEngine.Excalidraw;
  function DesignExcalidraw(props: ExcalidrawProps) {
    return <Base {...props} validateEmbeddable={isScreenLink}
      UIOptions={{ ...props.UIOptions, tools: { image: false } }}
      onLinkOpen={(element, event) => { if (screenIdOf(element)) event.preventDefault(); }}
      renderEmbeddable={(element) => {
        const id = screenIdOf(element);
        return id ? <ScreenFrame id={id} width={element.width} height={element.height} /> : null;
      }}
      excalidrawAPI={(api) => { props.excalidrawAPI?.(api); hooks.current.onApi(api); }}
      onChange={(elements, appState, files) => { props.onChange?.(elements, appState, files); hooks.current.onChange(elements, appState); }} />;
  }
  return { ...realSketchEditorEngine, Excalidraw: DesignExcalidraw };
}
