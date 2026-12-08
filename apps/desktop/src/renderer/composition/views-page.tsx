import { useT } from '@jini-ai/ui';
import { viewIdFromHash, type ViewSummary, type ViewsBridge } from '@difm/contracts';
import { ViewsPage as Page, type ViewsUi } from '@difm/views-design/react';
import { usePageHash } from '../shared/page-hash.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { CanvasEditor } from '../views/CanvasEditor.tsx';
import { ViewCanvas } from '../views/ViewCanvas.tsx';
import { ViewEditor } from '../views/ViewEditor.tsx';
import { useView } from '../views/live-data.ts';
import '../views/views.css';
import { invoke } from '../bridge.ts';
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
};

export function ViewsPage({ bridge, saved, pinnedId }: {
  bridge?: ViewsBridge; saved: { views: ViewSummary[]; error: string }; pinnedId?: string;
}) {
  const t = useT();
  const hash = usePageHash();
  const id = pinnedId ?? viewIdFromHash(hash);
  return <Page bridge={bridge} saved={saved} id={id} ui={{ t, commands, IconButton, EmptyState, PageHeading, CanvasEditor, ViewCanvas, ViewEditor, useView }} />;
}
