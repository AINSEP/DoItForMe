import type { EditorDownload } from '../../../contracts/embedded-editors.ts';
import type { Invoke, RendererCommandCall } from '../contracts/index.ts';

export function createCommandPort(transport: (call: RendererCommandCall) => Promise<unknown>): Invoke {
  return ((id, input) => transport({ id, input })) as Invoke;
}

export const assistantPositionKey = 'difm.assistant.corner';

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
