import type { KeyboardEvent } from 'react';
import type { Selection } from './files-state.ts';

export type KeyCommands = {
  order: readonly string[]; selection: Selection; columns: () => number;
  open: () => void; look: () => void; remove: () => void; rename: () => void; duplicate: () => void;
  newFolder: () => void; up: () => void; search: () => void;
};

function focusRow(id: string) {
  requestAnimationFrame(() => {
    const row = document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`);
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
  });
}

/** Moves focus by `step` rows; with Shift the selection grows from the anchor. */
function step(commands: KeyCommands, by: number | 'first' | 'last', extend: boolean) {
  const { order, selection } = commands;
  if (!order.length) return;
  const index = selection.focus ? order.indexOf(selection.focus) : -1;
  const target = by === 'first' ? 0 : by === 'last' ? order.length - 1 : index < 0 ? 0 : Math.max(0, Math.min(order.length - 1, index + by));
  const id = order[target]!;
  if (extend) selection.extend(id); else selection.set([id]);
  focusRow(id);
}

function bindings(commands: KeyCommands): Record<string, () => void> {
  const columns = commands.columns();
  const moves: Record<string, number | 'first' | 'last'> = { ArrowDown: columns, ArrowUp: -columns, Home: 'first', End: 'last' };
  if (columns > 1) Object.assign(moves, { ArrowRight: 1, ArrowLeft: -1 });
  const keys: Record<string, () => void> = {
    Enter: commands.open, 'Mod+ArrowDown': commands.open, 'Mod+o': commands.open, ' ': commands.look,
    Delete: commands.remove, Backspace: commands.remove, 'Mod+Backspace': commands.remove,
    'Mod+a': () => commands.selection.set(commands.order), Escape: () => commands.selection.clear(),
    F2: commands.rename, 'Mod+d': commands.duplicate, 'Mod+Shift+n': commands.newFolder, 'Mod+ArrowUp': commands.up, 'Mod+f': commands.search,
  };
  for (const [key, by] of Object.entries(moves)) {
    keys[key] = () => step(commands, by, false);
    keys[`Shift+${key}`] = () => step(commands, by, true);
  }
  return keys;
}

function keyName(event: KeyboardEvent) {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return `${event.metaKey || event.ctrlKey ? 'Mod+' : ''}${event.shiftKey ? 'Shift+' : ''}${key}`;
}

/** Ignores keys typed into fields and keys inside dialogs and menus. */
function ignored(target: EventTarget) {
  const element = target as HTMLElement;
  return element.isContentEditable || Boolean(element.closest?.('input, textarea, select, dialog, [role="dialog"], [role="menu"], button:not([data-row-id])'));
}

export function handleFilesKey(event: KeyboardEvent, commands: KeyCommands) {
  if (event.altKey || event.defaultPrevented || ignored(event.target)) return;
  const run = bindings(commands)[keyName(event)];
  if (!run) return;
  event.preventDefault();
  run();
}
