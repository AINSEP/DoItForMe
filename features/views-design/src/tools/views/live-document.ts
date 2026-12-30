import { CHANGED, CommandRefusal } from '@difm/commands';
import type { AssistantObject, DocumentContent, EditorAddress, EditorSelection, EmbeddedPatch, LiveDocumentOperation, LiveDocumentSnapshot } from '@difm/contracts';

export type RequestLiveDocument = (
  operation: Extract<LiveDocumentOperation, { type: 'read' | 'update' }>, signal: AbortSignal,
) => Promise<LiveDocumentSnapshot | undefined>;
export type SaveLiveDocument = (
  operation: Extract<LiveDocumentOperation, { type: 'save' }>, signal: AbortSignal,
) => Promise<number>;
export type PatchLiveDocument = (content: DocumentContent, patch: DocPatch, selection?: EditorSelection) => Promise<DocumentContent>;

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
  if (!snapshot) throw new CommandRefusal('INPUT', 'The live document is unavailable. Keep it open and retry the command.');
  return snapshot;
}

type DocPatch = Extract<EmbeddedPatch, { op: 'doc.insert' | 'doc.replace_section' | 'doc.rewrite_selection' | 'doc.replace_text' | 'doc.format' | 'doc.insert_image' }>;

export async function updateLiveDocument({ request, address, revision, patch, signal, live, patchDocument }: {
  request: RequestLiveDocument; address: EditorAddress; revision: number; patch: DocPatch; signal: AbortSignal; live: LiveDocumentSnapshot; patchDocument: PatchLiveDocument;
}) {
  if (live.revision !== revision) throw changed();
  const { html } = await patchDocument({ kind: 'Document', html: live.html }, patch, live.selection);
  const next = await request({ address, type: 'update', revision, html }, signal);
  if (!next) throw changed();
  return next;
}

export function isLiveDocumentPatch(patch: EmbeddedPatch): patch is DocPatch {
  return ['doc.insert', 'doc.replace_section', 'doc.rewrite_selection', 'doc.replace_text', 'doc.format', 'doc.insert_image'].includes(patch.op);
}

function changed() { return new CommandRefusal(CHANGED, 'The live document changed. Read it again before editing.'); }
