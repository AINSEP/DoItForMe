import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import { sortableHandle } from '@difm/sortable-nav';
import { defaultSidebarOrder, sidebarOrder, sidebarMove, sidebarRequest, versionedSidebarOrder, type SidebarOrder } from '../../contracts/sidebar.ts';
import { moveSidebar, sidebarLayout } from '../../renderer/nav/sidebar-layout.ts';
import type { AppValues } from '../app-values.ts';
import { emptyInput, registerAction } from './actions.ts';
import { command, userCall, type DesktopRegistry } from './service.ts';

const key = 'sidebarOrder';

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
      if (JSON.stringify(read()) !== JSON.stringify(expected)) throw new Error('The sidebar order changed.');
      values.restore({ entries: [[key, previous]] });
      changed();
    };
  };
  registerAction(registry, {
    id: 'sidebar.list', input: emptyInput, risk: 'read',
    description: 'List sidebar sections and their visible items in the current order, with IDs for sidebar.move and stable handles (group:<section>, item:<id>).',
    apply: () => sidebarLayout(groups(), read() ?? defaultSidebarOrder).visible.map(({ section, label, items }) => ({
      section, label, handle: sortableHandle({ kind: 'group', id: section }),
      items: items.map(({ id, label }) => ({ id, label, handle: sortableHandle({ kind: 'item', id }) })),
    })),
  });
  registry.register(command({
    id: 'sidebar.move', input: sidebarMove, output: versionedSidebarOrder, risk: 'local-reversible', inverse,
    description: 'Move a sidebar section above or below another section, or move an item within or into a section. Example: to move Files above Tasks, pass kind section, section files, anchor tasks, position before. For items, omit anchor to place the item at the end of the target section.',
    apply: (move) => save(moveSidebar(groups(), read() ?? defaultSidebarOrder, move)),
  }));
  registry.register(command({
    id: 'sidebar.reset', input: emptyInput, output: versionedSidebarOrder, risk: 'local-reversible', inverse,
    description: 'Reset sidebar section and item order to defaults, preserving collapsed and expanded preferences.',
    apply: () => save(defaultSidebarOrder),
  }));
  return async (raw: unknown) => {
    const request = sidebarRequest.parse(raw);
    if (request.action === 'move') await registry.invoke('sidebar.move', request.move, userCall());
    else await registry.invoke('sidebar.reset', {}, userCall());
  };
}
