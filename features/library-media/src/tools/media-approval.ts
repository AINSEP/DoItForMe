import { CommandRefusal, type ApprovalPreview } from '@difm/commands';
import type { MediaEditState, MediaPreviewChange } from '@difm/contracts';
import type { LibraryItem } from '../core/index.js';
import type { MediaEdits } from '../core/media-port.js';

const size = (width: number | undefined, height: number | undefined) => width ? `${width} × ${height ?? 0} px` : 'size unknown';

function changeText({ operation, name, tags, width, height }: MediaPreviewChange) {
  const resulting = size(width, height);
  const changes: Record<MediaPreviewChange['operation'], string> = {
    rename: `Rename to ${name}`,
    tag: `Set tags: ${tags.join(', ') || 'none'}`,
    crop: `Crop to ${resulting}`,
    rotate: `Rotate. The result is ${resulting}`,
    resize: `Resize to ${resulting}`,
    convert: `Convert to ${name}, ${resulting}`,
  };
  return changes[operation];
}

function imageText(item: LibraryItem, { width, height }: MediaEditState) {
  return `${item.name} (LIB:${item.id}), ${size(width, height)}, ${Math.ceil(item.size / 1024)} KB`;
}

/** Describe the exact waiting preview, so two images with one name still read differently. */
export async function imageEditApproval({ item, previewId, mediaEdits }: {
  item: LibraryItem; previewId: string; mediaEdits: MediaEdits;
}): Promise<ApprovalPreview> {
  const state = await mediaEdits.inspect(item.id);
  if (state.preview?.previewId !== previewId) throw new CommandRefusal('INPUT', 'This image preview expired. Prepare the edit again.');
  return { title: 'Apply the image edit?', confirmLabel: 'Apply edit', detail: `${changeText(state.preview)}: ${item.name}`,
    rows: [{ label: 'Image', value: imageText(item, state) }] };
}
