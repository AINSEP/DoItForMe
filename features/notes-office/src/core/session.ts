import { type DraftRevision, type OfficeSession, type editorAddress } from '@difm/contracts';
import type { z } from 'zod';
type EditorAddress = z.infer<typeof editorAddress>;

const open: OfficeSession<AbortSignal>['open'] = async ({
  navigate, activate, waitForDocument, documentId, signal,
}) => {
  signal.throwIfAborted();
  navigate();
  if (waitForDocument && documentId) {
    const snapshot = await waitForDocument({ type: 'read', address: { id: documentId }, waitForEditor: true }, signal);
    if (!snapshot) throw new Error('The document editor did not become ready. Keep it open and retry doc.open.');
  }
  signal.throwIfAborted();
  activate();
};

/** Only the exact draft edited in this run may be saved implicitly by export. */
export function createOfficeSession(): OfficeSession<AbortSignal> {
  const edits = new WeakMap<object, Map<string, DraftRevision>>();
  const key = ({ id, node }: EditorAddress) => JSON.stringify([id, node]);
  const matches = (expected: DraftRevision | undefined, actual: DraftRevision) =>
    expected?.revision === actual.revision && expected.storedRevision === actual.storedRevision;
  return {
    open,
    recordDraft(run, address, before, after) {
      const drafts = edits.get(run) ?? new Map<string, DraftRevision>();
      const target = key(address);
      if (!before.dirty || matches(drafts.get(target), before)) drafts.set(target, after);
      else drafts.delete(target);
      edits.set(run, drafts);
    },
    ownsDraft(run, address, draft) {
      return matches(edits.get(run)?.get(key(address)), draft);
    },
  };
}
