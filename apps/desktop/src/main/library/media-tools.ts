import { workspaceFileGrants } from '../workspace-files.ts';
import { z } from 'zod';
import type { Library } from '@difm/library';
import type { DesktopRunScope } from '../desktop-agent-turn-policy.ts';
import { scopedRecordCommand } from '../commands/scoped.ts';
import { mediaEdit } from '../../contracts/media-edits.ts';
import type { MediaEdits } from './media-edits.ts';
import { visibleItem } from './tools.ts';

export function mediaTools({ mediaEdits, library, scopeOf }: {
  mediaEdits: MediaEdits; library: Library; scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  const address = z.strictObject({ id: z.uuid().optional() });
  const versioned = address.extend({ revision: z.string().regex(/^[a-f0-9]{64}$/u) });
  const target = (runId: string, id?: string) => {
    const scope = scopeOf({ runId });
    if (!scope?.libraryChatId) throw new Error('Media editing requires an active chat.');
    const object = scope.assistantContext?.object;
    const selected = object?.kind === 'media' ? object.id : undefined;
    const key = id ?? selected;
    if (!key) throw new Error('Select an image in Media or Library Files.');
    if (key !== selected) visibleItem({ library, reference: 'LIB:' + key, chatId: scope.libraryChatId, approved: workspaceFileGrants(scope) });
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
