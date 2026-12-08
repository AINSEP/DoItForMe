// Build and typecheck adapter for frozen imports. Canvas 0.7.8's Excalidraw entry also
// re-exports the portable sketch-editor types from @jini-ai/canvas/sketch-editor.
export { SketchEditor, realSketchEditorEngine } from '@jini-ai/canvas/adapters/excalidraw';
export type { AppState, ExcalidrawImperativeAPI, ExcalidrawProps, SketchEditorEnginePort, SketchScene } from '@jini-ai/canvas/adapters/excalidraw';
