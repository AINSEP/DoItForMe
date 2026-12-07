import type { Notes } from '@difm/notes';
import { stickiesListInput, stickyCreateInput, stickyId, stickyMoveInput, stickyPatch, stickyWindowBounds } from '../../contracts/stickies.ts';
import { registerAction } from '../commands/actions.ts';
import type { DesktopRegistry } from '../commands/service.ts';
import type { Stickies } from './service.ts';

export function stickyTrashPreview(note: Pick<ReturnType<Notes['get']>, 'title'>) {
  return { title: 'Move sticky to Trash?', detail: note.title, confirmLabel: 'Move to Trash' };
}

export function registerStickyCommands({ registry, stickies }: { registry: DesktopRegistry; stickies: Stickies }) {
  registerAction(registry, {
    id: 'stickies.list', description: 'Read the Stickies board in order, including UUIDs, text revisions, colors, pin states and saved window bounds. Optionally search note text. Pass offset to page through results or id to read one sticky.',
    input: stickiesListInput,
    risk: 'read', apply: ({ query, offset = 0, id }, { actor }) => {
      const all = id ? [stickies.get(id)] : stickies.list(query);
      return { items: actor === 'user' ? all.slice(offset) : all.slice(offset, offset + 25), total: all.length, desktopAvailable: stickies.desktopAvailable };
    },
  });
  registerAction(registry, {
    id: 'stickies.create', description: 'Create a quick sticky note without approval. Yellow is the default.',
    input: stickyCreateInput,
    risk: 'local-reversible', apply: stickies.create, example: { text: 'Pick up the keys' },
  });
  registerAction(registry, {
    id: 'stickies.update', description: 'Edit a sticky’s text or recolor it. Read the current revision with stickies.list before updating text.',
    input: stickyPatch, risk: 'local-reversible', apply: stickies.update,
  });
  registerAction(registry, {
    id: 'stickies.move', description: 'Reorder a sticky by UUID to a one-based position on the full Stickies board. Read current order with stickies.list.',
    input: stickyMoveInput, risk: 'local-reversible', apply: stickies.move,
  });
  registerAction(registry, {
    id: 'stickies.pin', description: 'Open a sticky in an always-on-top desktop window. Optionally give window bounds in screen coordinates.',
    input: stickyWindowBounds, risk: 'local-reversible', apply: (input) => stickies.pin({ ...input, pinned: true }),
  });
  const unpin = registerAction(registry, {
    id: 'stickies.unpin', description: 'Close a pinned sticky window, leaving the note on the board. Its latest window bounds are kept.',
    input: stickyId, risk: 'local-reversible', apply: (input) => stickies.pin({ ...input, pinned: false }),
  });
  registerAction(registry, {
    id: 'stickies.delete', description: 'Move a sticky to Trash with the user’s approval. Restore it with trash.restore.',
    input: stickyId, risk: 'destructive', apply: ({ id }, caller) => {
      stickies.remove(id, caller);
    }, revision: ({ id }) => String(stickies.get(id).revision), approval: ({ id }) => stickyTrashPreview(stickies.get(id)),
  });
  registerAction(registry, {
    id: 'stickies.to_todo', description: 'Convert a nonempty sticky into a To-do and keep the original text as an ordinary searchable note. This removes the sticky from the board and closes its pinned window.',
    input: stickyId, risk: 'local-reversible', apply: stickies.toTodo,
  });
  return unpin;
}
