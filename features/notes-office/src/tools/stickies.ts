import { revisionBinding, defineCommand, type Caller } from '@difm/commands';
import { stickiesListInput, stickiesPage, stickyCreateInput, stickyId, stickyMoveInput, stickyNote, stickyPatch, stickyWindowBounds } from '@difm/contracts';
import { z } from 'zod';
import type { Stickies } from '../core/stickies.js';

export function stickyTrashPreview(note: { title: string }) {
  return { title: 'Move sticky to Trash?', detail: note.title, confirmLabel: 'Move to Trash' };
}

export function stickyCommands<C extends Caller>(stickies: Stickies) {
  const command = defineCommand<C>();
  return [
  command({ output: stickiesPage,
    id: 'stickies.list', description: 'Read the Stickies board in order, including UUIDs, text revisions, colors, pin states and saved window bounds. Optionally search note text. Pass offset to page through results or id to read one sticky.',
    input: stickiesListInput,
    risk: 'read', apply: ({ query, offset = 0, id }, { actor }) => {
      const all = id ? [stickies.get(id)] : stickies.list(query);
      return { items: actor === 'user' ? all.slice(offset) : all.slice(offset, offset + 25), total: all.length, desktopAvailable: stickies.desktopAvailable };
    },
  }),
  command({ output: stickyNote,
    id: 'stickies.create', description: 'Create a quick sticky note without approval. Yellow is the default.',
    input: stickyCreateInput,
    risk: 'local-reversible', apply: stickies.create, example: { text: 'Pick up the keys' },
  }),
  command({ output: stickyNote,
    id: 'stickies.update', description: 'Edit a sticky’s text or recolor it. Read the current revision with stickies.list before updating text.',
    input: stickyPatch, risk: 'local-reversible', apply: stickies.update,
  }),
  command({ output: stickyNote,
    id: 'stickies.move', description: 'Reorder a sticky by UUID to a one-based position on the full Stickies board. Read current order with stickies.list.',
    input: stickyMoveInput, risk: 'local-reversible', apply: stickies.move,
  }),
  command({ output: stickyNote,
    id: 'stickies.pin', description: 'Open a sticky in an always-on-top window in the desktop app only. Pass the exact id from stickies.create or stickies.list. Check desktopAvailable with stickies.list when unsure. In a browser, explain that pinning requires the desktop app. Omit bounds for default placement.',
    input: stickyWindowBounds, example: { id: '00000000-0000-4000-8000-000000000001' }, risk: 'local-reversible', apply: (input) => stickies.pin({ ...input, pinned: true }),
  }),
  command({ output: stickyNote,
    id: 'stickies.unpin', description: 'Close a pinned sticky window, leaving the note on the board. Its latest window bounds are kept.',
    input: stickyId, risk: 'local-reversible', apply: (input) => stickies.pin({ ...input, pinned: false }),
  }),
  command({ output: z.null(),
    id: 'stickies.delete', description: 'Move a sticky to Trash with the user’s approval. Restore it with trash.restore.',
    input: stickyId, risk: 'destructive', apply: ({ id }, caller) => {
      stickies.remove(id, caller);
      return null;
    }, approvalBinding: revisionBinding('1', 'stickies.delete', stickyId, ({ id }) => String(stickies.get(id).revision)), approval: ({ id }) => stickyTrashPreview(stickies.get(id)),
  }),
  command({ output: z.strictObject({ id: z.uuid(), noteId: z.uuid() }),
    id: 'stickies.to_todo', description: 'Convert a nonempty sticky into a To-do and keep the original text as an ordinary searchable note. This removes the sticky from the board and closes its pinned window.',
    input: stickyId, risk: 'local-reversible', apply: stickies.toTodo,
  }),
  ];
}
