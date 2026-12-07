import { Suspense, lazy } from 'react';
import { loadDesignPage } from '@difm/views-design/react';
import type { DesignBridge } from '@difm/contracts';
import { useFormats } from '../i18n/index.ts';
import { BoardView } from '../pages/design/BoardView.tsx';
import { useBoardList } from '../pages/design/live-design.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { usePageHash } from '../shared/page-hash.ts';
import { TitleDialog } from './design-dialogs.tsx';
import { invoke } from '../bridge.ts';

const Page = lazy(loadDesignPage);

export function DesignPage({ bridge, itemId }: { bridge?: DesignBridge; itemId?: string }) {
  const formats = useFormats();
  const hash = usePageHash();
  return <Suspense fallback={<p role="status">{formats.t('Loading Design…')}</p>}>
    <Page bridge={bridge} itemId={itemId} hash={hash} ui={{ formats, BoardView, useBoardList, IconButton, EmptyState, PageHeading, TitleDialog,
      addSamples: () => invoke('design.board.addSamples', {}),
      createBoard: (input) => invoke('design.board.create', input),
      renameBoard: (input) => invoke('design.board.rename', input),
      trashBoard: (input) => invoke('design.board.delete', input), }} />
  </Suspense>;
}
