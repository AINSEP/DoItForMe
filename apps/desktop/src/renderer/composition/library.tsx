import { StickySearchResults } from './stickies.tsx';
import { libraryViewActions } from '../bridge.ts';
import { LibraryPage } from '@difm/library-media/react';
import type { LibraryBridge } from '../../contracts/library.ts';
import { pageLibraryFilters } from '../../features/first-call/renderer/index.ts';
import { pageContextMarks } from './page-context.ts';
import { openLibraryFile } from './files.ts';
import { FileDropHint, useFileDrop } from '../components/FileDrop.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { importMessage } from '../shared/library-ui.ts';
import { usePageHash } from '../shared/page-hash.ts';

const navigate = (hash: string) => { window.location.hash = hash; };

export default function LibraryRoute({ library }: { library: LibraryBridge }) {
  return <LibraryPage library={library} actions={libraryViewActions(library)} usePageHash={usePageHash} useFileDrop={useFileDrop}
    navigate={navigate} openFile={openLibraryFile} pageEntity={pageContextMarks.entity} pageLibraryFilters={pageLibraryFilters}
    StickySearch={StickySearchResults} FileDropHint={FileDropHint} TabBar={TabBar} TabPanel={TabPanel} PageHeading={PageHeading} EmptyState={EmptyState} importMessage={importMessage} />;
}
