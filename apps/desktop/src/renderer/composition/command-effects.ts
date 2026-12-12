import type { ChartSpec, ViewRequest, ViewsBridge } from '@difm/contracts';
import type { AppDataBridge } from '../../contracts/app-data.ts';
import type { EditorDownload } from '../../contracts/embedded-editors.ts';

export const assistantPositionKey = 'difm.assistant.corner';

// The chat storage adapter supplies its own per-conversation key and serialized snapshot.
export function savePluginSnapshot(key: string, value: string) {
  localStorage.setItem(key, value);
}

export function rememberAssistantPosition(corner: string) {
  localStorage.setItem(assistantPositionKey, corner);
}

export function downloadOfficeFile({ bytes, mime, name }: EditorDownload) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function openOfficeAssistant() {
  window.dispatchEvent(new Event('difm:office-assist'));
}

/** Puts a prepared request in the assistant composer and opens the assistant. */
export function composeForAssistant(text: string) {
  openOfficeAssistant();
  window.dispatchEvent(new CustomEvent('difm:assistant-compose', { detail: text }));
}

// These capabilities keep the existing checked transport actions when binding feature UI.
// They are limited to the discriminants used by the extracted renderers.
type ViewEffect = Extract<ViewRequest, { type:
  'create' | 'save' | 'undo' | 'pin' | 'rename' | 'duplicate' | 'reorder' | 'undoReorder' | 'trash'
  | 'templateReview' | 'templateInstall' | 'pluginPageMount' | 'pluginPageCommand' | 'pluginPageRelease'
  | 'widgetMount' | 'widgetEvent' | 'widgetRelease' | 'editorPatch' | 'office'
}>;

export function requestViewEffect<R extends ViewEffect>(bridge: ViewsBridge, request: R) {
  return bridge.request(request);
}

export function saveWorkspaceChart(bridge: AppDataBridge, spec: ChartSpec) {
  return bridge.saveChart(spec);
}
