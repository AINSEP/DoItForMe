import type { LiveDocumentSnapshot } from '../../contracts/live-document.ts';
import type { AssistantObject } from '../../contracts/assistant-context.ts';
import type { EditorAddress, EmbeddedPatch } from '../../contracts/embedded-editors.ts';
import type { RequestLiveDocument } from '../chat-live-document.ts';
import { patchDocument } from './embedded-documents.ts';

export function activeLiveDocument<Request>({ request, active, officeId, address }: {
  request?: Request; active?: AssistantObject; officeId?: string; address: EditorAddress;
}) {
  const isActive = officeId && !address.node
    ? address.id === officeId
    : active?.kind === 'doc' && active.id === address.id && active.node === address.node;
  return isActive ? request : undefined;
}

export async function readLiveDocument(request: RequestLiveDocument, address: EditorAddress, signal: AbortSignal) {
  const snapshot = await request({ address, type: 'read' }, signal);
  if (!snapshot) throw new Error('The live document is unavailable. Keep it open and retry the command.');
  return snapshot;
}

type DocPatch = Extract<EmbeddedPatch, { op: 'doc.insert' | 'doc.replace_section' | 'doc.rewrite_selection' | 'doc.format' }>;

export async function updateLiveDocument({ request, address, revision, patch, signal, live }: {
  request: RequestLiveDocument; address: EditorAddress; revision: number; patch: DocPatch; signal: AbortSignal; live: LiveDocumentSnapshot;
}) {
  if (live.revision !== revision) throw changed();
  const { html } = await patchDocument({ kind: 'Document', html: live.html }, patch, live.selection);
  const next = await request({ address, type: 'update', revision, html }, signal);
  if (!next) throw changed();
  return { revision: next.revision, pending: 0, undoable: true, unsaved: true };
}

export function isLiveDocumentPatch(patch: EmbeddedPatch): patch is DocPatch {
  return ['doc.insert', 'doc.replace_section', 'doc.rewrite_selection', 'doc.format'].includes(patch.op);
}

function changed() { return new Error('The live document changed. Read it again before editing.'); }
