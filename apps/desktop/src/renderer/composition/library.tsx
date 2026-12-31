import { openRoute } from '@difm/contracts/route-location';
import { StickySearchResults } from './stickies.tsx';
import { bindFilesActions, libraryViewActions, readBridge } from '../bridge.ts';
import { LibraryPage, cardFileActions } from '@difm/library-media/react';
import type { LibraryBridge } from '../../contracts/library.ts';
import { pageLibraryFilters } from '../shared/page-context-marks.ts';
import { pageContextMarks } from './page-context.ts';
import { openLibraryFile } from './files.ts';
import { FileDropHint, useFileDrop } from '../components/FileDrop.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { importMessage } from '../shared/library-ui.ts';
import { usePageHash } from '../shared/page-hash.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

const navigate = (hash: string) => { openRoute(hash); };
async function readImage(id: string) {
  const files = readBridge({ win: window })?.files;
  return (await files?.request({ type: 'preview', key: 'library:' + id }))?.bytes;
}

function libraryCards() {
  const files = readBridge({ win: window })?.files;
  return files && { IconButton, Dialog: WorkspaceDialog, actions: cardFileActions(bindFilesActions(files).run) };
}

export default function LibraryRoute({ library }: { library: LibraryBridge }) {
  return <LibraryPage library={library} actions={libraryViewActions(library)} usePageHash={usePageHash} useFileDrop={useFileDrop}
    navigate={navigate} openFile={openLibraryFile} readImage={readImage} pageEntity={pageContextMarks.entity} pageLibraryFilters={pageLibraryFilters}
    StickySearch={StickySearchResults} FileDropHint={FileDropHint} TabBar={TabBar} TabPanel={TabPanel} PageHeading={PageHeading} EmptyState={EmptyState} importMessage={importMessage} cards={libraryCards()} />;
}
