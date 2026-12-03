import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { libraryFileHref, viewerRoute, type FileEntry, type FilesBridge, type ViewerContext, type ViewerTab } from '../contracts/index.ts';
import type { LibraryBridge } from '../../../contracts/library.ts';
import type { PdfViewState } from '../../../contracts/pdf.ts';
import type { ViewsBridge } from '../../../contracts/views.ts';
import { errorText } from './use-files.ts';

let context: ViewerContext | undefined;

let filesSelection: { hash: string; keys: string[]; folders: string[] } | undefined;

export function rememberFilesSelection(keys: string[], folders: string[]) {
  const selection = { hash: location.hash, keys: keys.slice(0, 50), folders: folders.slice(0, 50) };
  filesSelection = selection;
  return () => { if (filesSelection === selection) filesSelection = undefined; };
}

export function readViewerContext(hash: string): ViewerContext | undefined {
  if (!context) return;
  const active = context.active;
  const selected = filesSelection?.hash === hash ? filesSelection : undefined;
  return { tabs: context.tabs, active: active && viewerRoute(hash)?.key === active.key ? activeWithSelection(active) : undefined,
    selectedFiles: selected?.keys, selectedFolders: selected?.folders };
}

function activeWithSelection(active: NonNullable<ViewerContext['active']>) {
  const selection = readSelection();
  return selection ? { ...active, selection } : active;
}

function readSelection() {
  const selection = window.getSelection();
  const content = document.querySelector('.difm-file-viewer-content');
  if (!selection?.anchorNode || !selection.focusNode || !content) return;
  if (content.contains(selection.anchorNode) && content.contains(selection.focusNode)) return selection.toString().trim().slice(0, 300);
}

function useOpenTabs(files?: FilesBridge, library?: LibraryBridge, views?: ViewsBridge) {
  const [tabs, setTabs] = useState<ViewerTab[]>([]);
  useEffect(() => {
    if (!files) return;
    let live = true;
    let latest = 0;
    const refresh = () => {
      const request = ++latest;
      void files.request({ type: 'tabs-list' }).then((result) => {
        if (live && request === latest) setTabs(result.tabs);
      }, () => undefined);
    };
    refresh();
    const stop = [files.onChanged({ listener: refresh }), library?.onChanged({ listener: refresh }), views?.onChanged({ listener: refresh })];
    return () => { live = false; stop.forEach((unsubscribe) => unsubscribe?.()); };
  }, [files, library, views]);
  return tabs;
}

function useActiveFile(key: string | undefined, files?: FilesBridge, library?: LibraryBridge, views?: ViewsBridge) {
  const [state, setState] = useState<{ key: string; entry?: FileEntry; error?: string }>();
  useEffect(() => {
    if (!key || !files) return;
    let live = true;
    let latest = 0;
    const read = (type: 'tabs-visit' | 'get') => {
      const request = ++latest;
      void files.request({ type, key }).then((entry) => {
        if (live && request === latest) setState({ key, entry });
      }, (error: unknown) => { if (live && request === latest) setState({ key, error: errorText(error) }); });
    };
    read('tabs-visit');
    const refresh = () => read('get');
    const stops = [files.onChanged({ listener: refresh }), library?.onChanged({ listener: refresh }), views?.onChanged({ listener: refresh })];
    return () => { live = false; stops.forEach((stop) => stop?.()); };
  }, [files, key, library, views]);
  return state?.key === key ? state : undefined;
}

export function useViewerSession(hash: string, files?: FilesBridge, library?: LibraryBridge, views?: ViewsBridge) {
  const route = viewerRoute(hash);
  const file = useActiveFile(route?.key, files, library, views);
  const tabs = useOpenTabs(files, library, views);
  const [position, setPosition] = useState<{ key?: string; officeId?: string; page?: number; focusedFieldId?: string }>({});
  const activeKey = file?.entry?.key ?? route?.key;
  const setPdfView = useCallback(({ page, focusedFieldId }: PdfViewState) => {
    setPosition((current) => current.key === activeKey && current.page === page && current.focusedFieldId === (focusedFieldId ?? undefined)
      ? current : { key: activeKey, page, focusedFieldId: focusedFieldId ?? undefined });
  }, [activeKey]);
  const setOfficeId = useCallback((officeId: string) => setPosition({ key: activeKey, officeId }), [activeKey]);
  useLayoutEffect(() => {
    const tab = tabs.find(({ key }) => key === activeKey);
    const { page, officeId, focusedFieldId } = position.key === activeKey ? position : {};
    context = { tabs, active: tab && { ...tab, officeId, page, focusedFieldId } };
  }, [tabs, activeKey, position]);
  useEffect(() => {
    const entry = file?.entry;
    if (!entry || location.hash !== hash || !route) return;
    if ((entry.key !== route.key || /^#\/(?:library(?:-media|-documents)?|sheets)\//u.test(hash) ||
      (hash.startsWith('#/files/') && entry.preview === 'pdf')) && entry.href !== hash) location.replace(entry.href);
  }, [file, hash, route]);
  return { tabs, route, file, activeKey, setPdfView, setOfficeId };
}

export type ViewerSession = ReturnType<typeof useViewerSession>;

export function openLibraryFile(id: string) {
  location.hash = libraryFileHref(id);
}
