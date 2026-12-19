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
    description: 'Reset sidebar section and item order and show all individual links, preserving collapsed or expanded sections.',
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
    description: 'List sidebar sections and their items in the current order, including hidden links, with IDs for sidebar.move and stable handles (group:<section>, item:<id>).',
    apply: () => describeSidebar(groups(), read() ?? defaultSidebarOrder, hidden()),
  }));
  registry.register(command({
    id: 'sidebar.move', input: sidebarMove, output: versionedSidebarOrder, risk: 'local-reversible', inverse,
    description: 'Move a sidebar section above or below another section, or move an item within or into a section. Example: to move Files above Tasks, pass kind section, section files, anchor tasks, position before. For items, omit anchor to place the item at the end of the target section.',
    apply: (move) => save(moveSidebar(groups(), read() ?? defaultSidebarOrder, move)),
  }));
  registerSidebarReset({ registry, values, changed, read });
  return async (raw: unknown) => {
    const request = sidebarRequest.parse(raw);
    if (request.action === 'move') await registry.invoke('sidebar.move', request.move, userCall());
    else await registry.invoke('sidebar.reset', {}, userCall());
  };
}
