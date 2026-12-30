import { useCallback, useEffect, useRef } from 'react';
import { reorderTabIds, type TabStripDropEdge } from '@jini-ai/ui/tab-strip';
import { maxOpenFiles, type FileEntry } from '@difm/contracts/files';
import { useFilesSnapshot, type FilesPorts, type useFileAction } from './use-files.js';
import { useFilesView } from './use-files-page.js';
import type { ViewerSession } from './viewer-session.js';

/** The file to show after a tab closes: the one that takes its place, else the one before it. */
export function neighborTab(previous: readonly string[], closed: string, open: readonly string[]) {
  const index = previous.indexOf(closed);
  const candidates = [...previous.slice(index + 1), ...previous.slice(0, Math.max(0, index)).reverse()];
  return candidates.find((key) => open.includes(key));
}

function listOpenFiles(openFiles: readonly string[], items: readonly FileEntry[], active?: FileEntry) {
  const known = new Map(items.map((entry) => [entry.key, entry]));
  if (active) known.set(active.key, active);
  return openFiles.flatMap((key) => known.get(key) ?? []);
}

export function useFileTabs({ ports, session, action }: { ports: FilesPorts; session: ViewerSession; action: ReturnType<typeof useFileAction> }) {
  const { files } = ports;
  const { snapshot } = useFilesSnapshot(ports);
  const { preferences: { openFiles }, loaded, update } = useFilesView(files);
  const active = session.viewing ? session.file?.entry : undefined;
  const activeKey = active?.key;
  // Remembers the shown file's tab, so a tab that disappears reads as closed instead of not yet added.
  const shown = useRef<{ key: string; order: readonly string[] } | undefined>(undefined);
  const { folderId } = session;
  const { run } = action;
  const items = snapshot?.items;
  const show = useCallback(async (key: string | undefined) => {
    const home = items?.find((entry) => entry.key === key)?.folderId;
    await files.run(key ? { type: 'open', key, folderId: home, target: 'viewer' } : { type: 'open', folderId });
  }, [files, folderId, items]);
  const change = useCallback(async (edit: (open: readonly string[]) => string[]) => {
    const saved = await files.run({ type: 'view' });
    await update({ openFiles: edit(saved.openFiles) });
  }, [files, update]);

  // The assistant closes tabs through the same preference, so both paths end here.
  useEffect(() => {
    if (!loaded) return;
    if (!activeKey) { shown.current = undefined; return; }
    if (openFiles.includes(activeKey)) { shown.current = { key: activeKey, order: openFiles }; return; }
    const last = shown.current;
    if (last?.key === activeKey) {
      if (last.order.length) void run(() => show(neighborTab(last.order, activeKey, openFiles)));
      shown.current = { key: activeKey, order: [] };
      return;
    }
    shown.current = { key: activeKey, order: [] };
    void change((open) => [...open.filter((key) => key !== activeKey), activeKey].slice(-maxOpenFiles)).catch((failure: unknown) => {
      shown.current = undefined;
      return run(() => Promise.reject(failure));
    });
  }, [activeKey, openFiles, loaded, run, show, change]);

  return {
    tabs: listOpenFiles(openFiles, items ?? [], active),
    activeKey: activeKey ?? (session.viewing ? session.route?.key : undefined),
    show: (key: string) => void run(() => show(key)),
    close: (key: string) => void run(async () => { await change((open) => open.filter((other) => other !== key)); }),
    reorder: (source: string, target: string, edge: TabStripDropEdge) =>
      void run(async () => { await change((open) => reorderTabIds({ tabIds: open, sourceId: source, targetId: target, edge })); }),
  };
}
