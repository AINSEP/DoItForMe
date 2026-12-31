import { readRoute } from '@difm/contracts/route-location';
import { waitForLiveEditor } from '@difm/notes-office/react';
import { offScreenChatMessage } from '@difm/contracts';
import { operateWorkspacePage } from './page-controls.ts';
import type { EditorAddress } from '../contracts/embedded-editors.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import { maxDeckExportBytes, type DeckRenderOperation, type LiveDocumentCall, type LiveDocumentOperation, type LiveDocumentSnapshot, type TimedLiveDocumentOperation } from '../contracts/live-document.ts';
import { readBridge } from './bridge.ts';

type Editor = { address: EditorAddress; hash: string;
  apply: (operation: Extract<LiveDocumentOperation, { type: 'read' | 'update' }>) => LiveDocumentSnapshot | undefined;
  save: (operation: Extract<LiveDocumentOperation, { type: 'save' }>) => Promise<number>;
};
const editors = new Set<Editor>();

export function registerLiveDocument(address: EditorAddress, handlers: Pick<Editor, 'apply' | 'save'>) {
  const editor = { address, hash: readRoute(), ...handlers };
  editors.add(editor);
  return () => { editors.delete(editor); };
}

async function exportDeck(token: string, operation: DeckRenderOperation): Promise<LiveDocumentCall> {
  const decks = readBridge({ win: window })?.decks;
  if (!decks) throw new Error('Slide rendering is unavailable.');
  const { renderDeck } = await import('./composition/documents-export.ts');
  const file = await renderDeck(decks, operation.deck, operation.format, operation.slideId);
  if (file.size > maxDeckExportBytes) throw new Error('The slide export exceeds 64 MB.');
  return { type: 'exported', token, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** Reading is open to any chat. Anything that moves or edits the page belongs to the chat on screen. */
function changesPage(operation: TimedLiveDocumentOperation) {
  if (operation.type !== 'page-control') return operation.type === 'update' || operation.type === 'save';
  // Main asks page.context with a destination after it opens a page, and with toMove before it moves one.
  if (operation.capabilityId === 'page.context') return Boolean(operation.input['destination'] || operation.input['toMove']);
  return operation.capabilityId !== 'page.find_elements';
}

function refuseOffScreen(operation: TimedLiveDocumentOperation, onScreen?: () => boolean) {
  if (changesPage(operation) && onScreen?.() === false) throw new Error(offScreenChatMessage);
}

async function runOperation(token: string, operation: TimedLiveDocumentOperation, editorHash: string, signal: AbortSignal): Promise<LiveDocumentCall> {
  if (operation.type === 'page-control') {
    return { type: 'page-reply', token, ...(await operateWorkspacePage(operation, signal)) };
  }
  if (operation.type === 'exportDeck') return exportDeck(token, operation);
  const { id, node } = operation.address;
  const isCurrent = () => editorHash === readRoute();
  const findEditor = () => isCurrent()
    ? [...editors].find(({ address, hash }) => hash === editorHash && address.id === id && address.node === node)
    : undefined;
  if (operation.type === 'save') {
    const editor = findEditor();
    if (!editor) throw new Error('The live document is unavailable. Keep it open and retry saving.');
    return { type: 'saved', token, storedRevision: await editor.save(operation) };
  }
  const read = () => findEditor()?.apply(operation);
  const snapshot = operation.type === 'read' && operation.waitForEditor
    ? await waitForLiveEditor({ read, isCurrent, expiresAt: operation.expiresAt, signal })
    : read();
  return { type: 'reply', token, snapshot: snapshot ?? null };
}

export async function answerLiveDocument({ token, runId, bridge, editorHash, signal, onScreen }: {
  token: string; runId?: string; bridge: ChatBridge; editorHash: string; signal: AbortSignal; onScreen?: () => boolean;
}) {
  const exchange = bridge.liveDocument;
  if (!exchange) return;
  const operation = await exchange({ type: 'read', token, runId });
  if (!operation) return;
  if (signal.aborted || Date.now() >= operation.expiresAt) return;
  let reply: LiveDocumentCall;
  try {
    refuseOffScreen(operation, onScreen);
    reply = await runOperation(token, operation, editorHash, signal);
  } catch (error) {
    reply = { type: 'failed', token, error: (error instanceof Error ? error.message : 'The editor operation failed.').slice(0, 1000) };
  }
  if (!signal.aborted && Date.now() < operation.expiresAt) await exchange({ ...reply, runId });
}
