import type { MediaEdit, MediaEditState, MediaPreviewChange } from '@difm/contracts';

export interface MediaEdits {
  inspect: (id: string) => Promise<MediaEditState>;
  propose: (id: string, revision: string, change: MediaEdit) => Promise<MediaPreviewChange>;
  review: (id: string, token: string, accept: boolean) => Promise<void>;
  undo: (id: string, revision: string) => void;
}
