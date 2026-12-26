import type { ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { type ViewSummary, type ViewsBridge } from '@difm/contracts';
import { ViewsPage as Page, type ViewsUi } from '@difm/views-design/react';
import { usePageHash } from '../shared/page-hash.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { CanvasEditor as Editor, useCanvasEdit } from '../views/CanvasEditor.tsx';
import { ViewCanvas } from './view-canvas.tsx';
import { ViewEditor } from '../views/ViewEditor.tsx';
import { useView } from '../views/live-data.ts';
import { invoke } from '../bridge.ts';
import { useBlockSources, ViewTargetRow } from './view-controls.tsx';
import { downloadSavedPage } from './views-design.tsx';

const commands: ViewsUi['commands'] = {
  create: (draft) => invoke('view.create', { type: 'create', draft }),
  edit: (input) => invoke('view.edit', { type: 'edit', ...input }),
  save: (input) => invoke('view.save', { type: 'save', ...input }),
  undo: (input) => invoke('view.undo', input),
  restore: (input) => invoke('view.trash', { type: 'trash', ...input, trashed: false }),
  pin: (input) => invoke('view.pin', input),
  download: downloadSavedPage,
  upgrade: (input) => invoke('view.templateUpgrade', input),
  trash: (input) => invoke('view.trash', { type: 'trash', ...input, trashed: true }),
  loadSample: (sample) => invoke('view.samples.load', { sample }),
};

/** The record addressed by the page link; chat cards and previews never follow it. */
function PageCanvas({ usePageHashHook = usePageHash, ...props }: ComponentProps<ViewsUi['ViewCanvas']> & {
  usePageHashHook?: typeof usePageHash;
}) {
  const hash = usePageHashHook();
  const row = new URLSearchParams(hash.split('?')[1]).get('row') ?? undefined;
  return <ViewTargetRow.Provider value={row}><ViewCanvas {...props} /></ViewTargetRow.Provider>;
}

function CanvasEditor(props: ComponentProps<ViewsUi['CanvasEditor']>) {
  return <Editor {...props} useT={useT} useBlockSources={useBlockSources} useCanvasEdit={useCanvasEdit} Canvas={ViewCanvas} />;
}

export function ViewsPage({ bridge, saved, pinnedId }: {
  bridge?: ViewsBridge; saved: { views: ViewSummary[]; error: string }; pinnedId?: string;
}) {
  const t = useT();
  const hash = usePageHash();
  return <Page bridge={bridge} saved={saved} pinnedId={pinnedId} hash={hash}
    ui={{ t, commands, IconButton, Glyph, TabBar, TabPanel, EmptyState, PageHeading, CanvasEditor, ViewCanvas: PageCanvas, ViewEditor, useView }} />;
}
