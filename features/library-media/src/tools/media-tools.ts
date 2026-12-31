import { CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import type { Library } from '../core/index.js';
import { scopedRecordCommand } from './scoped.js';
import { mediaEdit } from '@difm/contracts';
import type { MediaEdits } from '../core/media-port.js';
import { visibleItem } from './library.js';

export function mediaTools({ mediaEdits, library, scopeOf }: {
  mediaEdits: MediaEdits; library: Library; scopeOf: (input: { runId: string }) => { chatId?: string; selected?: string; interactive?: boolean; approved?: readonly string[] } | null;
}) {
  const address = z.strictObject({ id: z.uuid().optional() });
  const versioned = address.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/u) });
  const target = (runId: string, id?: string) => {
    const scope = scopeOf({ runId });
    if (!scope?.chatId) throw new CommandRefusal('INPUT', 'Media editing requires an active chat.');
    const { selected } = scope;
    const key = id ?? selected;
    if (!key) throw new CommandRefusal('INPUT', 'Select an image in Media or Library Files.');
    if (key !== selected) visibleItem({ library, reference: 'LIB:' + key, chatId: scope.chatId, approved: scope.approved, interactive: scope.interactive });
    return key;
  };
  return [
    scopedRecordCommand({ id: 'media.read', description: 'Inspect the active or chat-visible image, including its pixel dimensions, metadata, revision, and pending preview.\nUse when: getting the current 64-hex revision, dimensions, or pending edit state before calling a media.<op> tool or media.undo.\nDon\'t use when: proposing an image edit — use media.<op> (such as crop, rotate, or resize) instead; or reverting the last applied edit — use media.undo instead.\nArguments: Optional id (UUID of a chat-visible Library image; omit to inspect the currently selected image in Media or Library Files).\nReturns: Object with id, name, tags, inspection state (including pixel dimensions and current revision), and pending (operation) and pendingPreviewId (UUID) when there is a preview. Pass that UUID as previewId to library.mediaReview to apply the preview.\nSide effects: None; read-only.\nFails when: Called outside an active chat, no image is selected/specified, or the image is not visible in this chat (INPUT); or command is unavailable (UNAVAILABLE).\nKeywords: inspect image, photo dimensions, image revision. Examples: "Check the dimensions of the image I have open"; "Read the current revision of this photo before editing."',
      risk: 'read', input: address, run: async ({ runId, data }) => {
        const id = target(runId, data.id);
        const { preview, ...state } = await mediaEdits.inspect(id);
        const item = library.get({ id });
        return { id, name: item?.name, tags: item?.tags, ...state, pending: preview?.operation, pendingPreviewId: preview?.previewId };
      } }),
    ...mediaEdit.options.map(({ shape: { op, ...fields } }) => scopedRecordCommand({
      id: 'media.' + op.value,
      description: 'Prepare a local image ' + op.value + ' preview on the active or chat-visible image for the owner to review.\nUse when: proposing a ' + op.value + ' edit on an image after reading its current revision with media.read.\nDon\'t use when: inspecting image metadata or revision — use media.read instead; or undoing the latest applied edit — use media.undo instead.\nArguments: revision (64-char hex revision from media.read), optional id (UUID of a chat-visible image; omit for the active image), plus the ' + op.value + ' parameters defined by this tool’s schema.\nReturns: Proposed preview with previewId (UUID), operation, name, tags, and optional dimensions.\nSide effects: Creates a local edit preview on the image without applying it. Use library.mediaReview with accept: true and the returned previewId to ask the owner to apply it.\nFails when: Called outside an active chat, no image is selected/visible, revision/parameters fail validation (INPUT), or undo is running (BUSY).\nKeywords: image ' + op.value + ', edit photo, preview image change. Examples: "Preview a ' + op.value + ' edit on this photo"; "Prepare a ' + op.value + ' change on the selected image."',
      risk: 'local-reversible', input: z.strictObject({ ...fields, ...versioned.shape }),
      run: ({ runId, data }) => {
        const { revision, id, ...change } = data;
        return mediaEdits.propose(target(runId, id), revision, mediaEdit.parse({ ...change, op: op.value }));
      },
    })),
    scopedRecordCommand({ id: 'media.undo', description: 'Undo the latest applied edit on the active or chat-visible image at its current revision.\nUse when: reverting the most recently applied media edit on an image using the revision from media.read.\nDon\'t use when: inspecting the image state — use media.read instead; or proposing a new edit preview — use a media.<op> tool instead.\nArguments: revision (64-char hex revision from media.read) and optional id (UUID of a chat-visible image; omit for the active image).\nReturns: {undone: true}.\nSide effects: Reverts the latest applied edit on the target image.\nFails when: Called outside an active chat, no image is selected/visible, revision is stale or invalid (INPUT), or command undo is running (BUSY).\nKeywords: undo image edit, revert photo, roll back picture. Examples: "Undo the last change I applied to this image"; "Revert the previous edit on the open photo."',
      risk: 'local-reversible', input: versioned, run: ({ runId, data }) => {
        mediaEdits.undo(target(runId, data.id), data.revision);
        return { undone: true };
      } }),
  ];
}
