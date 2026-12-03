import { capturePageContext } from '../features/first-call/renderer/index.ts';
import { currentAssistantContext } from './assistant-context.ts';
import type { EditorAddress } from '../contracts/embedded-editors.ts';
import type { ChatBridge } from '../contracts/bridge.ts';
import type { LiveDocumentOperation, LiveDocumentSnapshot } from '../contracts/live-document.ts';

type Editor = { address: EditorAddress; hash: string; apply: (operation: LiveDocumentOperation) => LiveDocumentSnapshot | undefined };
const editors = new Set<Editor>();

export function registerLiveDocument(address: EditorAddress, apply: Editor['apply']) {
  const editor = { address, hash: location.hash, apply };
  editors.add(editor);
  return () => { editors.delete(editor); };
}

export async function answerLiveDocument({ token, bridge, originalHash, signal }: {
  token: string; bridge: ChatBridge; originalHash: string; signal: AbortSignal;
}) {
  const exchange = bridge.liveDocument;
  if (!exchange) return;
  const operation = await exchange({ type: 'read', token });
  if (!operation) return;
  if (operation.type === 'context') {
    const snapshot = signal.aborted || Date.now() >= operation.expiresAt ? null : capturePageContext(currentAssistantContext().assistantContext);
    await exchange({ type: 'context-reply', token, snapshot });
    return;
  }
  const { id, node } = operation.address;
  const editor = [...editors].find(({ address, hash }) => hash === originalHash && hash === location.hash && address.id === id && address.node === node);
  const snapshot = signal.aborted || Date.now() >= operation.expiresAt ? null : editor?.apply(operation) ?? null;
  await exchange({ type: 'reply', token, snapshot });
}
