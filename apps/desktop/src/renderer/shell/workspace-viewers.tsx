import { lazy, Suspense } from 'react';
import { useT } from '@jini-ai/ui';
import { OfficePage, OfficeFileEditor } from '../composition/notes-office.tsx';
import { officeDocumentsSlot } from '../composition/office-documents.tsx';
import { AdminPresentation } from '../components/AdminPresentation.tsx';
import { PagePlaceholder } from '../components/PagePlaceholder.tsx';
import { pluginPageRoute } from '../../contracts/plugin-pages.ts';
import { PluginFullPage } from '../views/PluginFullPage.tsx';
import { CustomPage } from '../views/CustomPage.tsx';
import { ViewsPage, useSavedViews } from '../views/ViewsPage.tsx';
import { slidesPanelId } from '../pages/slides/routes.ts';
import { designPanelId } from '../pages/design/routes.ts';
import { FoldersWorkspace, useViewerSession } from '../../features/files/renderer/index.ts';
import { customPanelId, viewsPanelId } from '../views/routes.ts';
import { bindFilesActions } from '../bridge.ts';
import type { DifmBridge } from '../../contracts/bridge.ts';
import type { FolderTreePreferences } from '../../contracts/file-layout.ts';
import type { DifmPanel } from '../nav/panels.ts';

function OfficeLoading({ useTranslate = useT }: { useTranslate?: typeof useT }) {
  const t = useTranslate();
  return <p role="status">{t('Opening Office…')}</p>;
}

function SlidesLoading({ useTranslate = useT }: { useTranslate?: typeof useT }) {
  const t = useTranslate();
  return <p role="status">{t('Loading Slides…')}</p>;
}

function renderOffice(id: string, bridge?: DifmBridge) {
  const kind = id === 'office-docs' ? 'Document' : id === 'office-sheets' ? 'Spreadsheet' : undefined;
  if (bridge?.views && kind) return <Suspense fallback={<OfficeLoading />}><OfficePage kind={kind} bridge={bridge.views} library={bridge.library} /></Suspense>;
}

const SlidesPage = lazy(() => import('../pages/slides/SlidesPage.tsx'));

function renderSlidesPage(id: string, bridge: DifmBridge | undefined) {
  if (id !== slidesPanelId) return;
  const office = bridge?.decks && { decks: bridge.decks, library: bridge.library, sheets: bridge.sheets };
  return <AdminPresentation><Suspense fallback={<SlidesLoading />}>
    <SlidesPage bridge={office} />
  </Suspense></AdminPresentation>;
}

const DesignPage = lazy(() => import('../pages/design/DesignPage.tsx'));

function DesignLoading({ useTranslate = useT }: { useTranslate?: typeof useT }) {
  const t = useTranslate();
  return <p role="status">{t('Loading Design…')}</p>;
}

function renderDesignPage(id: string, bridge: DifmBridge | undefined) {
  if (id !== designPanelId) return;
  return <AdminPresentation><Suspense fallback={<DesignLoading />}>
    <DesignPage bridge={bridge?.design} />
  </Suspense></AdminPresentation>;
}

const PdfFile = lazy(() => import('../pages/pdf/PdfFile.tsx'));

function ViewerLoading({ useTranslate = useT }: { useTranslate?: typeof useT }) {
  const t = useTranslate();
  return <p className="difm-file-viewer-notice" role="status">{t('Opening file…')}</p>;
}

export function renderFileWorkspace(bridge: DifmBridge | undefined, session: ReturnType<typeof useViewerSession>, saved: ReturnType<typeof useSavedViews>, tree: FolderTreePreferences) {
  if ((!session.place && !session.route) || !bridge?.files) return;
  const { files, library, pdf, views, decks, design, notes, tasks, chat } = bridge;
  return <Suspense fallback={<ViewerLoading />}><FoldersWorkspace session={session} tree={tree} ports={{ files: bindFilesActions(files), library, pdf, views, decks, design, notes }} tasks={tasks} conversations={chat.history} editors={{
    deck: (itemId) => <Suspense fallback={<SlidesLoading />}><SlidesPage itemId={itemId} bridge={decks && { decks, library, sheets: bridge.sheets }} /></Suspense>,
    board: (itemId) => <Suspense fallback={<DesignLoading />}><DesignPage itemId={itemId} bridge={design} /></Suspense>,
    page: (pinnedId) => views && <AdminPresentation><ViewsPage bridge={views} saved={saved} pinnedId={pinnedId} /></AdminPresentation>,
    pdf: (file) => <Suspense fallback={<ViewerLoading />}><PdfFile {...file} bridge={pdf} /></Suspense>,
    office: ({ onOpen, ...file }) => views && <Suspense fallback={<ViewerLoading />}><OfficeFileEditor {...file} onOpen={onOpen} notes={notes} editor={officeDocumentsSlot(views)} /></Suspense>,
  }} /></Suspense>;
}

function renderViewsPage({ panel, bridge, saved }: { panel: DifmPanel; bridge: DifmBridge['views']; saved: ReturnType<typeof useSavedViews> }) {
  if (panel.id === customPanelId && bridge) return <AdminPresentation><CustomPage bridge={bridge} pages={saved.views} error={saved.error} /></AdminPresentation>;
  if (bridge && pluginPageRoute.safeParse(panel.id).success) {
    const page = panel.render.pluginPage;
    if (page?.trust === 'stub') return <AdminPresentation><PagePlaceholder content={panel.render} description={page.description} /></AdminPresentation>;
    return <AdminPresentation><PluginFullPage bridge={bridge} route={panel.id} page={page} /></AdminPresentation>;
  }
  if (panel.id !== viewsPanelId && !panel.render.savedViewId) return;
  return <AdminPresentation><ViewsPage bridge={bridge} saved={saved} pinnedId={panel.render.savedViewId} /></AdminPresentation>;
}

export function renderActivePage({ activeId, panel, bridge, views, saved, filePage }: Omit<Parameters<typeof renderViewsPage>[0], 'bridge'> & {
  activeId: string; bridge?: DifmBridge; views?: DifmBridge['views']; filePage?: ReturnType<typeof renderFileWorkspace>;
}) {
  return filePage ?? renderOffice(activeId, bridge) ?? renderSlidesPage(activeId, bridge) ?? renderDesignPage(activeId, bridge)
    ?? renderViewsPage({ panel, bridge: views, saved });
}
