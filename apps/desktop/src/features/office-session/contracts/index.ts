import type { EditorAddress } from '../../../contracts/embedded-editors.ts';

export type LiveEditorRead = { address: EditorAddress; type: 'read'; waitForEditor?: true };
export type DraftRevision = { revision: number; storedRevision: number; dirty: boolean };

export type OfficeSession = {
  open: (input: {
    navigate: () => void; activate: () => void; documentId?: string; signal: AbortSignal;
    waitForDocument?: (input: LiveEditorRead, signal: AbortSignal) => Promise<DraftRevision | undefined>;
  }) => Promise<void>;
  recordDraft: (run: object, address: EditorAddress, before: DraftRevision, after: DraftRevision) => void;
  ownsDraft: (run: object, address: EditorAddress, draft: DraftRevision) => boolean;
};
