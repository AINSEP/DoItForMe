import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { filesRoute, libraryFileHref, viewerRoute, type FileEntry, type ViewerContext } from '../contracts/index.ts';
import type { FilesPorts } from './use-files.ts';

type ViewerSources = Partial<Pick<FilesPorts, 'files' | 'library' | 'views' | 'decks' | 'design' | 'notes'>>;
import type { PdfViewState } from '../../../contracts/pdf.ts';
import { errorText } from './use-files.ts';

let context: { hash: string; workspace: ViewerContext } | undefined;

function viewerSelection() {
  const selection = window.getSelection();
  const preview = document.querySelector('.difm-file-viewer-content');
  if (!selection?.anchorNode || !selection.focusNode || !preview) return;
  if (preview.contains(selection.anchorNode) && preview.contains(selection.focusNode)) return selection.toString().trim().slice(0, 300);
}

export function readViewerContext(hash: string): ViewerContext | undefined {
  const workspace = context?.hash === hash ? context.workspace : undefined;
  if (!workspace) {
    const place = filesRoute(hash);
    return place && { folderId: place.folder };
  }
  if (!workspace.active) return workspace;
  const selection = viewerSelection();
  return selection ? { ...workspace, active: { ...workspace.active, selection } } : workspace;
}

function useActiveFile(key: string | undefined, folderId: string | null | undefined, bridge?: ViewerSources) {
  const { files, library, views, decks, design, notes } = bridge ?? {};
  const [state, setState] = useState<{ key: string; entry?: FileEntry; error?: string }>();
  useEffect(() => {
    if (!key || !files) return;
    let live = true;
    let latest = 0;
    const refresh = () => {
      const request = ++latest;
      void files.run({ type: 'get', key, folderId }).then((entry) => {
        if (live && request === latest) setState({ key, entry });
      }, (error: unknown) => { if (live && request === latest) setState({ key, error: errorText(error) }); });
    };
    refresh();
    const stops = [files.onChanged({ listener: refresh }), library?.onChanged({ listener: refresh }), views?.onChanged({ listener: refresh }),
      decks?.onChanged({ listener: refresh }), design?.onChanged({ listener: refresh }), notes?.onChanged({ listener: refresh })];
    return () => { live = false; stops.forEach((stop) => stop?.()); };
  }, [files, key, folderId, library, views, decks, design, notes]);
  return state?.key === key ? state : undefined;
}

export function useViewerSession(hash: string, bridge?: ViewerSources) {
  const place = filesRoute(hash);
  const route = resolveViewerRoute(hash, Boolean(place?.viewer));
  const viewing = Boolean(place?.viewer || route);
  const file = useActiveFile(route?.key, place?.folder, bridge);
  const activeKey = route?.key;
  const lastKey = useRef<string | undefined>(undefined);
  const folderId = currentFolder(place, file?.entry);
  const { position, setPdfView, setOfficeId } = useViewerPosition(activeKey);
  useLayoutEffect(() => {
    const entry = file?.entry;
    if (entry) lastKey.current = entry.key;
    if (!viewing && !filesRoute(hash)) { context = undefined; return; }
    const { page, officeId, focusedFieldId } = position.key === activeKey ? position : {};
    const active = entry ? { key: entry.key, id: entry.id, name: entry.name, kind: entry.kind, preview: entry.preview, href: entry.href, officeId, page, focusedFieldId } : undefined;
    context = { hash, workspace: { folderId, active } };
  }, [hash, viewing, file, folderId, activeKey, position]);
  return { place, route, file, folderId, viewing, lastKey: lastKey.current, setPdfView, setOfficeId };
}

function currentFolder(place: ReturnType<typeof filesRoute>, entry?: FileEntry) {
  return place ? place.folder : entry?.folderId ?? null;
}

function resolveViewerRoute(hash: string, canonical: boolean) {
  const route = viewerRoute(hash);
  return canonical || route?.type === 'library' || route?.type === 'office' ? route : undefined;
}

function useViewerPosition(activeKey: string | undefined) {
  const [position, setPosition] = useState<{ key?: string; officeId?: string; page?: number; focusedFieldId?: string }>({});
  const setPdfView = useCallback(({ page, focusedFieldId }: PdfViewState) => {
    setPosition((current) => current.key === activeKey && current.page === page && current.focusedFieldId === (focusedFieldId ?? undefined)
      ? current : { key: activeKey, page, focusedFieldId: focusedFieldId ?? undefined });
  }, [activeKey]);
  const setOfficeId = useCallback((officeId: string) => setPosition({ key: activeKey, officeId }), [activeKey]);
  return { position, setPdfView, setOfficeId };
}

export type ViewerSession = ReturnType<typeof useViewerSession>;

export function openLibraryFile(id: string) {
  location.hash = libraryFileHref(id);
}
