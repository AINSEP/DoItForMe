import { revisionBinding, defineCommand, type Caller } from '@difm/commands';
import { stickiesListInput, stickiesPage, stickyCreateInput, stickyId, stickyMoveInput, stickyNote, stickyPatch, stickyWindowBounds } from '@difm/contracts';
import { z } from 'zod';
import type { Stickies } from '../core/notes-ports.js';

export function stickyTrashPreview(note: { title: string }) {
  return { title: 'Move sticky to Trash?', detail: note.title, confirmLabel: 'Move to Trash' };
}

export function stickyCommands<C extends Caller>(stickies: Stickies) {
  return [...stickyBoardCommands<C>(stickies), ...stickyWindowCommands<C>(stickies)];
}

function stickyBoardCommands<C extends Caller>(stickies: Stickies) {
  const command = defineCommand<C>();
  return [
  command({ output: stickiesPage,
    id: 'stickies.list',
    description: 'List notes on the Stickies board in order (or read one by id) with revisions, colors, pin states, and window bounds.\nUse when: Finding a sticky\'s UUID, current revision, board order, or checking desktopAvailable before updating, reordering, pinning, deleting, or converting a sticky.\nDon\'t use when: Searching regular Markdown notes — use note.list or note.search instead; creating a new sticky — use stickies.create instead.\nArguments: Optional query (text search, max 240 chars), optional id (UUID to read one sticky), and optional offset (non-negative integer; agent callers receive up to 25 items per page).\nReturns: StickiesPage with items (array of { id, title, text, revision, color, order, pinned, bounds? }), total (integer), and desktopAvailable (boolean).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid UUID/offset, Error ("This sticky is unavailable.") if id does not exist, or UNAVAILABLE if disabled.\nKeywords: list stickies, sticky notes board, check stickies, sticky ids. Examples: "Show all my sticky notes"; "Find my sticky note about picking up keys".',
    input: stickiesListInput,
    risk: 'read', apply: ({ query, offset = 0, id }, { actor }) => {
      const all = id ? [stickies.get(id)] : stickies.list(query);
      return { items: actor === 'user' ? all.slice(offset) : all.slice(offset, offset + 25), total: all.length, desktopAvailable: stickies.desktopAvailable };
    },
  }),
  command({ output: stickyNote,
    id: 'stickies.create',
    description: 'Create a new quick sticky note on the Stickies board without needing approval.\nUse when: Jotting down a short colored sticky note (yellow by default).\nDon\'t use when: Writing a full Markdown note with tags/links — use note.create instead; creating a tracked task — use task.create instead.\nArguments: Optional text (string, max 4,000 chars; defaults to "") and optional color ("yellow", "green", "blue", "pink", or "gray"; defaults to "yellow").\nReturns: Created StickyNote with id, title, text, revision, color, order, and pinned (false).\nSide effects: Creates a new sticky note at the end of the Stickies board and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT if text exceeds 4,000 chars or color is invalid, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create sticky, new sticky note, post-it note, quick reminder note. Examples: "Create a pink sticky note saying Pick up the keys"; "Jot down a quick sticky note for my call at 3pm".',
    input: stickyCreateInput,
    risk: 'local-reversible', apply: stickies.create, example: { text: 'Pick up the keys' },
  }),
  command({ output: stickyNote,
    id: 'stickies.update',
    description: 'Edit the text and/or change the color of an existing sticky note.\nUse when: Updating a sticky\'s text (pass revision from stickies.list) or recoloring a sticky.\nDon\'t use when: Reordering a sticky on the board — use stickies.move instead; editing a regular Markdown note — use note.update instead.\nArguments: id (required sticky UUID from stickies.list), optional text (string, max 4,000 chars), revision (positive integer, required whenever text is provided), and optional color ("yellow", "green", "blue", "pink", or "gray"). Supply at least text+revision or color.\nReturns: Updated StickyNote with id, title, text, revision, color, order, pinned, and bounds.\nSide effects: Updates the sticky\'s text and/or color and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT if neither text nor color is given or text lacks revision, Error ("This sticky is unavailable.") or revision conflict if missing/stale, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: edit sticky, change sticky color, update sticky note text. Examples: "Change my keys sticky note to green"; "Update the text on that yellow sticky note".',
    input: stickyPatch, risk: 'local-reversible', apply: stickies.update,
  }),
  command({ output: stickyNote,
    id: 'stickies.move',
    description: 'Reorder a sticky note to a 1-based position on the full Stickies board.\nUse when: Moving a sticky up or down in the Stickies board order after reading current positions with stickies.list.\nDon\'t use when: Moving a sticky window on the desktop screen — use stickies.pin with bounds instead; changing sticky text or color — use stickies.update instead.\nArguments: id (required sticky UUID from stickies.list) and position (required 1-based positive integer up to total sticky count).\nReturns: Updated StickyNote with its new 0-based order.\nSide effects: Recomputes and saves board order for affected stickies and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT on invalid UUID or position < 1, Error ("Choose a position on the Stickies board.") if id is missing or position exceeds board length, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: reorder sticky, move sticky first, change sticky order. Examples: "Move my grocery sticky note to the top of the board"; "Put that pink sticky in position 2".',
    input: stickyMoveInput, risk: 'local-reversible', apply: stickies.move,
  }),
  ];
}

function stickyWindowCommands<C extends Caller>(stickies: Stickies) {
  const command = defineCommand<C>();
  return [
  command({ output: stickyNote,
    id: 'stickies.pin',
    description: 'Pin a sticky note into an always-on-top floating window in the desktop app.\nUse when: Floating a sticky note on the desktop screen (check desktopAvailable from stickies.list; in browser mode explain that pinning requires the desktop app).\nDon\'t use when: Closing a pinned sticky window — use stickies.unpin instead; pinning a Playground chart — use visualization.change instead.\nArguments: id (required sticky UUID from stickies.create or stickies.list) and optional bounds ({ x, y, width, height } integers; omit for default placement).\nReturns: Updated StickyNote with pinned: true and saved bounds.\nSide effects: Opens an always-on-top desktop window for the sticky, marks it pinned, and saves bounds.\nFails when: Throws CommandRefusal with code UNAVAILABLE if not running in the desktop app (desktopAvailable is false), INPUT on invalid UUID/bounds, Error ("This sticky is unavailable.") if id is missing, or BUSY while undoing.\nKeywords: pin sticky, float sticky window, always on top note, pop out sticky. Examples: "Pin my keys sticky note so it stays on top"; "Pop out that sticky note as a floating window".',
    input: stickyWindowBounds, example: { id: '00000000-0000-4000-8000-000000000001' }, risk: 'local-reversible', apply: (input) => stickies.pin({ ...input, pinned: true }),
  }),
  command({ output: stickyNote,
    id: 'stickies.unpin',
    description: 'Close a pinned floating sticky window while keeping the sticky note and its saved window bounds on the board.\nUse when: Dismissing a floating always-on-top sticky window without deleting the sticky.\nDon\'t use when: Deleting the sticky note — use stickies.delete instead; pinning a sticky window — use stickies.pin instead.\nArguments: id (required sticky UUID from stickies.list).\nReturns: Updated StickyNote with pinned: false and preserved bounds.\nSide effects: Closes the floating sticky window and updates pinned to false. Does not delete the note or clear its saved bounds.\nFails when: Throws CommandRefusal with code INPUT on invalid UUID, Error ("This sticky is unavailable.") if id is missing, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: unpin sticky, close floating sticky, hide sticky window. Examples: "Unpin that floating sticky note"; "Close the always-on-top window for my grocery sticky".',
    input: stickyId, risk: 'local-reversible', apply: (input) => stickies.pin({ ...input, pinned: false }),
  }),
  command({ output: z.null(),
    id: 'stickies.delete',
    approvalCopy: { title: 'Delete this sticky note?', summary: 'Removes this sticky note from the board.', actionVerb: 'Delete' },
    description: 'Move a sticky note to Trash after owner approval.\nUse when: Deleting a sticky note found via stickies.list (preferred over note.remove for stickies).\nDon\'t use when: Converting a sticky into a To-do — use stickies.to_todo instead; only closing its floating window — use stickies.unpin instead.\nArguments: id (required sticky UUID from stickies.list).\nReturns: null.\nSide effects: Moves the sticky note to Trash after owner approval (destructive risk). Restore with trash.restore.\nFails when: Throws CommandRefusal with code INPUT on invalid UUID, CHANGED if sticky revision changed during approval, CommandApprovalError if declined or cancelled, Error ("This sticky is unavailable.") if id is missing, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: delete sticky, trash sticky note, remove post-it. Examples: "Delete my old keys sticky note"; "Move that pink sticky to Trash".',
    input: stickyId, risk: 'destructive', apply: ({ id }, caller) => {
      stickies.remove(id, caller);
      return null;
    }, approvalBinding: revisionBinding('1', 'stickies.delete', stickyId, ({ id }) => String(stickies.get(id).revision)), approval: ({ id }) => stickyTrashPreview(stickies.get(id)),
  }),
  command({ output: z.strictObject({ id: z.uuid(), noteId: z.uuid() }),
    id: 'stickies.to_todo',
    description: 'Convert a non-empty sticky note into a To-do task while keeping its original text as a linked searchable note.\nUse when: Turning a sticky note into a tracked To-do item.\nDon\'t use when: Creating a brand-new To-do directly — use task.create instead; deleting a sticky without creating a task — use stickies.delete instead.\nArguments: id (required sticky UUID from stickies.list; the sticky must have non-empty text).\nReturns: Object with id (newly created To-do task UUID) and noteId (preserved note UUID linked to the task).\nSide effects: Creates a To-do task, links the underlying note to it, removes the sticky from the Stickies board, closes any pinned window, and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT on invalid UUID, Error ("Write something before converting this sticky.") if the sticky is blank, Error ("This sticky is unavailable.") if missing, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: sticky to todo, convert sticky to task, turn sticky into task. Examples: "Turn my keys sticky note into a To-do"; "Convert that yellow sticky into a task".',
    input: stickyId, risk: 'local-reversible', apply: stickies.toTodo,
  }),
  ];
}
