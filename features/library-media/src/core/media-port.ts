import type { MediaEdit, MediaEditState, MediaPreviewChange } from '@difm/contracts';

export interface MediaEdits {
  inspect: (id: string) => Promise<MediaEditState>;
  propose: (id: string, revision: string, change: MediaEdit) => Promise<MediaPreviewChange>;
  review: (id: string, previewId: string, accept: boolean, authorize?: () => void) => Promise<void>;
  undo: (id: string, revision: string) => void;
}
