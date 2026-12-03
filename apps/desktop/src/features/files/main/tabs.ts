import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { closeTabInput, fileItemKey, filesHash, reorderTabInput, tabKey, type FileEntry, type ViewerTab } from '../contracts/index.ts';
import { emptyInput, registerAction } from '../../../main/commands/actions.ts';
import type { CommandCaller, DesktopRegistry } from '../../../main/commands/service.ts';
import type { FilesService } from './service.ts';

const maxTabs = 50;

function summary({ key, id, name, kind, preview, href }: FileEntry): ViewerTab {
  return { key, id, name, kind, preview, href };
}

export function createViewerTabs({ db, service, changed }: { db: DatabaseSync; service: FilesService; changed: () => void }) {
  db.exec('CREATE TABLE IF NOT EXISTS file_viewer_tabs (id INTEGER PRIMARY KEY CHECK(id = 1), state TEXT NOT NULL) STRICT');
  const read = db.prepare('SELECT state FROM file_viewer_tabs WHERE id = 1');
  const write = db.prepare('INSERT INTO file_viewer_tabs VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET state = excluded.state');
  const state = z.object({ keys: z.array(fileItemKey).max(maxTabs), activeKey: fileItemKey.nullable() });
  const get = (): z.output<typeof state> => {
    const row = read.get() as { state: string } | undefined;
    return row ? state.parse(JSON.parse(row.state)) : { keys: [], activeKey: null };
  };
  const save = (next: z.output<typeof state>) => {
    write.run(JSON.stringify(next));
    changed();
  };
  const list = () => {
    const { keys, activeKey } = get();
    const tabs = keys.flatMap((key) => {
      try { return [summary(service.find(key))]; } catch { return []; }
    });
    return { tabs, activeKey: tabs.some(({ key }) => key === activeKey) ? activeKey : null };
  };
  const visit = (key: string) => {
    const entry = service.find(key);
    if (entry.type !== 'library' && entry.type !== 'office') return entry;
    const { keys, activeKey } = get();
    if (activeKey === entry.key && keys.includes(entry.key)) return entry;
    save({ keys: keys.includes(entry.key) ? keys : [...keys.slice(1 - maxTabs), entry.key], activeKey: entry.key });
    return entry;
  };
  const close = (key: string) => {
    const { tabs, activeKey } = list();
    const index = tabs.findIndex((tab) => tab.key === key);
    if (index < 0) return undefined;
    const remaining = tabs.filter((tab) => tab.key !== key);
    const neighbor = remaining[index] ?? remaining.at(-1);
    save({ keys: remaining.map((tab) => tab.key), activeKey: activeKey === key ? neighbor?.key ?? null : activeKey });
    return neighbor;
  };
  const reorder = (key: string, before: string | null) => {
    const { tabs, activeKey } = list();
    const keys = tabs.map((tab) => tab.key);
    if (key === before) return;
    if (!keys.includes(key) || (before && !keys.includes(before))) throw new Error('This viewer tab is unavailable.');
    const reordered = keys.filter((item) => item !== key);
    reordered.splice(before ? reordered.indexOf(before) : reordered.length, 0, key);
    save({ keys: reordered, activeKey });
  };
  return { list, visit, close, reorder };
}

export type ViewerTabs = ReturnType<typeof createViewerTabs>;

export function registerViewerCommands({ registry, tabs, navigate }: {
  registry: DesktopRegistry; tabs: ViewerTabs; navigate: (href: string, caller: CommandCaller) => void;
}) {
  registerAction(registry, { id: 'tabs.list', input: emptyInput, risk: 'read', description: 'List open file viewer tabs in order, including the active file tab.',
    apply: (_, caller) => {
      const state = tabs.list();
      const workspace = caller.chatScope?.workspace;
      return workspace ? { ...state, activeKey: workspace.viewer?.active?.key ?? null } : state;
    } });
  registerAction(registry, { id: 'tabs.visit', input: tabKey, risk: 'local-reversible', uiOnly: true,
    description: 'Register a file tab reached by a direct link or browser history.', apply: ({ key }) => tabs.visit(key) });
  registerAction(registry, { id: 'tabs.focus', input: tabKey, risk: 'local-reversible', description: 'Switch to an open file viewer tab by its key from tabs.list.',
    apply: ({ key }, caller) => {
      if (!tabs.list().tabs.some((tab) => tab.key === key)) throw new Error('This viewer tab is unavailable.');
      const entry = tabs.visit(key);
      navigate(entry.href, caller);
      return summary(entry);
    } });
  registerAction(registry, { id: 'tabs.close', input: closeTabInput, risk: 'local-reversible', description: 'Close a file viewer tab by key. If it is active, show the adjacent tab or Files.',
    apply: ({ key, activeKey }, caller) => {
      const active = caller.chatScope?.workspace?.viewer?.active?.key ?? (caller.actor === 'user' ? activeKey : undefined);
      const neighbor = tabs.close(key);
      if (active === key) navigate(neighbor?.href ?? filesHash(), caller);
      return { closed: key };
    } });
  registerAction(registry, { id: 'tabs.reorder', input: reorderTabInput, risk: 'local-reversible', description: 'Move a viewer tab before another tab key, or to the end with before null.',
    apply: ({ key, before }) => { tabs.reorder(key, before); return tabs.list(); } });
}
