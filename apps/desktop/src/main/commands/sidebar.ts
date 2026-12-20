import { CommandRefusal } from '@difm/commands';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { sortableHandle } from '@jini-ai/ui/sortable';
import { defaultSidebarOrder, sidebarOrder, sidebarMove, sidebarRequest, versionedSidebarOrder, type SidebarOrder } from '../../contracts/sidebar.ts';
import { moveSidebar, sidebarLayout } from '@difm/contracts';
import { displaySettings } from '../../contracts/app-data.ts';
import type { AppValues } from '../app-values.ts';
import { emptyInput, jsonOutput } from './actions.ts';
import { command, userCall, type DesktopRegistry } from './service.ts';

const key = 'sidebarOrder';
const visibilityKey = 'sidebarItems';

function describeSidebar(groups: readonly AdminNavGroup[], order: SidebarOrder, visibility: Record<string, boolean>) {
  return sidebarLayout(groups, order).visible.map(({ section, label, items }) => ({
    section, label, handle: sortableHandle({ kind: 'group', id: section }),
    items: items.map(({ id, label }) => ({ id, label, hidden: visibility[id] === false, handle: sortableHandle({ kind: 'item', id }) })),
  }));
}

function registerSidebarReset({ registry, values, changed, read }: {
  registry: DesktopRegistry; values: AppValues; changed: () => void; read: () => SidebarOrder | undefined;
}) {
  registry.register(command({
    id: 'sidebar.reset', input: emptyInput, output: versionedSidebarOrder, risk: 'local-reversible',
    description: 'Reset the sidebar section and item order to defaults and unhide all individual links.\nUse when: the user wants to restore the default sidebar layout and make all hidden sidebar links visible again.\nDon\'t use when: moving a single section or link — use sidebar.move instead; or inspecting the current sidebar layout — use sidebar.list instead.\nArguments: None (empty object {}).\nReturns: Default versionedSidebarOrder object.\nSide effects: Restores default sidebarOrder and clears sidebarItems hidden flags, preserving collapsed/expanded section states; undoable via command undo.\nFails when: Input is invalid (INPUT), undo is running (BUSY), or on undo if the sidebar changed after reset (INPUT).\nKeywords: reset sidebar, default navigation, unhide menu items.\nExamples: "Put my sidebar back to the default order"; "Reset the sidebar and show all hidden links."',
    inverse: () => {
      const visibility = values.read({ key: visibilityKey });
      const order = read();
      return (expected) => () => {
        if (values.read({ key: visibilityKey }) !== undefined || JSON.stringify(read()) !== JSON.stringify(expected)) {
          throw new CommandRefusal('INPUT', 'The sidebar changed.');
        }
        values.restore({ entries: [[key, order], [visibilityKey, visibility]] });
        changed();
      };
    },
    apply: () => {
      const order = versionedSidebarOrder.parse(defaultSidebarOrder);
      values.restore({ entries: [[key, order], [visibilityKey, undefined]] });
      changed();
      return order;
    },
  }));
}

export function registerSidebarCommands({ registry, values, groups, changed }: {
  registry: DesktopRegistry; values: AppValues; groups: () => readonly AdminNavGroup[]; changed: () => void;
}) {
  const read = () => sidebarOrder.optional().parse(values.read({ key }));
  const save = (order: SidebarOrder) => {
    const value = versionedSidebarOrder.parse(order);
    values.set({ key, value });
    changed();
    return value;
  };
  const inverse = () => {
    const previous = read();
    return (expected: SidebarOrder) => () => {
      if (JSON.stringify(read()) !== JSON.stringify(expected)) throw new CommandRefusal('INPUT', 'The sidebar order changed.');
      values.restore({ entries: [[key, previous]] });
      changed();
    };
  };
  const hidden = () => displaySettings.shape.sidebarItems.parse(values.read({ key: visibilityKey })) ?? {};
  registry.register(command({ output: jsonOutput,
    id: 'sidebar.list', input: emptyInput, risk: 'read',
    description: 'List all sidebar sections and items in their current order, including hidden links and sortable handles.\nUse when: inspecting the current sidebar layout or getting section, item, and anchor IDs before calling sidebar.move.\nDon\'t use when: reordering the sidebar — use sidebar.move instead; resetting it — use sidebar.reset instead; or listing navigable app routes — use navigation.list instead.\nArguments: None (empty object {}).\nReturns: Array of sections, each with section, label, handle ("group:<section>"), and items ([{id, label, hidden, handle: "item:<id>"}]).\nSide effects: None; read-only.\nFails when: Input is invalid (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: sidebar layout, menu order, hidden links.\nExamples: "Show me what is in my sidebar and in what order"; "Which sidebar links are currently hidden?"',
    apply: () => describeSidebar(groups(), read() ?? defaultSidebarOrder, hidden()),
  }));
  registry.register(command({
    id: 'sidebar.move', input: sidebarMove, output: versionedSidebarOrder, risk: 'local-reversible', inverse,
    description: 'Move a sidebar section or item to a new position in the navigation menu.\nUse when: the user asks to reorder sidebar sections or move an item within or into another section.\nDon\'t use when: inspecting current IDs and order — use sidebar.list instead; or restoring the default sidebar — use sidebar.reset instead.\nArguments: sidebarMove fields: for sections, {kind: "section", section, anchor, position: "before"|"after"}; for items, {kind: "item", item, targetSection, anchor?, position?} (omit anchor to place at the end of targetSection). Get IDs from sidebar.list.\nReturns: Updated versionedSidebarOrder object.\nSide effects: Persists the new sidebarOrder and updates the UI; does not hide items or change collapsed states; undoable via command undo.\nFails when: Move fields or IDs fail validation (INPUT), undo is running (BUSY), or on undo if the sidebar order changed (INPUT).\nKeywords: reorder sidebar, move menu item, rearrange navigation.\nExamples: "Move Files above Tasks in the sidebar"; "Put Calendar at the bottom of the Workspace section."',
    apply: (move) => save(moveSidebar(groups(), read() ?? defaultSidebarOrder, move)),
  }));
  registerSidebarReset({ registry, values, changed, read });
  return async (raw: unknown) => {
    const request = sidebarRequest.parse(raw);
    if (request.action === 'move') await registry.invoke('sidebar.move', request.move, userCall());
    else await registry.invoke('sidebar.reset', {}, userCall());
  };
}
