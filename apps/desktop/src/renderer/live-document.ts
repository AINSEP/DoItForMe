import { capturePageContext } from '../features/first-call/renderer/index.ts';
import { currentAssistantContext } from './assistant-context.ts';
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
  const editor = { address, hash: location.hash, ...handlers };
  editors.add(editor);
  return () => { editors.delete(editor); };
}

async function exportDeck(token: string, operation: DeckRenderOperation): Promise<LiveDocumentCall> {
  const decks = readBridge({ win: window })?.decks;
  if (!decks) throw new Error('Slide rendering is unavailable.');
  const { renderDeck } = await import('./pages/slides/export.ts');
  const file = await renderDeck(decks, operation.deck, operation.format);
  if (file.size > maxDeckExportBytes) throw new Error('The slide export exceeds 64 MB.');
  return { type: 'exported', token, bytes: new Uint8Array(await file.arrayBuffer()) };
}

async function runOperation(token: string, operation: TimedLiveDocumentOperation, originalHash: string): Promise<LiveDocumentCall> {
  if (operation.type === 'context') {
    const snapshot = capturePageContext(currentAssistantContext().assistantContext);
    return { type: 'context-reply', token, snapshot };
  }
  if (operation.type === 'exportDeck') return exportDeck(token, operation);
  const { id, node } = operation.address;
  const editor = originalHash === location.hash
    ? [...editors].find(({ address, hash }) => hash === originalHash && address.id === id && address.node === node)
    : undefined;
  if (operation.type === 'save') {
    if (!editor) throw new Error('The live document is unavailable. Keep it open and retry saving.');
    return { type: 'saved', token, storedRevision: await editor.save(operation) };
  }
  return { type: 'reply', token, snapshot: editor?.apply(operation) ?? null };
}

export async function answerLiveDocument({ token, bridge, originalHash, signal }: {
  token: string; bridge: ChatBridge; originalHash: string; signal: AbortSignal;
}) {
  const exchange = bridge.liveDocument;
  if (!exchange) return;
  const operation = await exchange({ type: 'read', token });
  if (!operation) return;
  if (signal.aborted || Date.now() >= operation.expiresAt) return;
  let reply: LiveDocumentCall;
  try {
    reply = await runOperation(token, operation, originalHash);
  } catch (error) {
    reply = { type: 'failed', token, error: (error instanceof Error ? error.message : 'The editor operation failed.').slice(0, 1000) };
  }
  if (!signal.aborted && Date.now() < operation.expiresAt) await exchange(reply);
}
