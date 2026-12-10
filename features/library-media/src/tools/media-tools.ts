import { CommandRefusal } from '@difm/commands';
import { z } from 'zod';
import type { Library } from '../core/index.js';
import { scopedRecordCommand } from './scoped.js';
import { mediaEdit } from '@difm/contracts';
import type { MediaEdits } from '../core/media-port.js';
import { visibleItem } from './library.js';

export function mediaTools({ mediaEdits, library, scopeOf }: {
  mediaEdits: MediaEdits; library: Library; scopeOf: (input: { runId: string }) => { chatId?: string; selected?: string; approved?: readonly string[] } | null;
}) {
  const address = z.strictObject({ id: z.uuid().optional() });
  const versioned = address.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/u) });
  const target = (runId: string, id?: string) => {
    const scope = scopeOf({ runId });
    if (!scope?.chatId) throw new CommandRefusal('INPUT', 'Media editing requires an active chat.');
    const { selected } = scope;
    const key = id ?? selected;
    if (!key) throw new CommandRefusal('INPUT', 'Select an image in Media or Library Files.');
    if (key !== selected) visibleItem({ library, reference: 'LIB:' + key, chatId: scope.chatId, approved: scope.approved });
    return key;
  };
  return [
    scopedRecordCommand({ id: 'media.read', description: 'Inspect the active or chat-visible image, including its pixel dimensions and current revision.',
      risk: 'read', input: address, run: async ({ runId, data }) => {
        const id = target(runId, data.id);
        const { preview, ...state } = await mediaEdits.inspect(id);
        const item = library.get({ id });
        return { id, name: item?.name, tags: item?.tags, ...state, pending: preview?.operation };
      } }),
    ...mediaEdit.options.map(({ shape: { op, ...fields } }) => scopedRecordCommand({
      id: 'media.' + op.value,
      description: 'Prepare a local image ' + op.value + ' preview on the active image or a chat-visible image. Read media.read for the current revision. The user applies the preview.',
      risk: 'local-reversible', input: z.strictObject({ ...fields, ...versioned.shape }),
      run: ({ runId, data }) => {
        const { revision, id, ...change } = data;
        return mediaEdits.propose(target(runId, id), revision, mediaEdit.parse({ ...change, op: op.value }));
      },
    })),
    scopedRecordCommand({ id: 'media.undo', description: 'Undo the latest applied change on the active image at its current revision.',
      risk: 'local-reversible', input: versioned, run: ({ runId, data }) => {
        mediaEdits.undo(target(runId, data.id), data.revision);
        return { undone: true };
      } }),
  ];
}
