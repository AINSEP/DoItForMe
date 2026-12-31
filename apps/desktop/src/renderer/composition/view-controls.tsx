import { useNativeDialog } from '@jini-ai/ui-kit/react/native';
import { useT } from '@jini-ai/ui';
import { createContext, lazy, Suspense, useRef, useContext, useEffect, useState, type ComponentProps, type SyntheticEvent } from 'react';
import type { OfficeKind } from '@difm/contracts';
import { CollectionView as Collection, EmbeddedSource as Source, PageDialog as Dialog,
  ViewEditor as Editor, ViewTable as Table, BlockFields as Fields, noImage, type BlockSources, type DataTool } from '@difm/views-design/react';
import { useTaskTableWindow } from './page-check.ts';
import { loadAssetPicker, useDeckList } from '@difm/documents/react';
import { documentsUi } from './documents.tsx';
import { LibraryImage } from './chat-data-view.tsx';
import { readBridge } from '../bridge.ts';
import { requestViewEffect } from './command-effects.ts';
import { useFormats } from '../i18n/index.ts';
import { DialogForm, DialogX, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

export const ViewTargetRow = createContext<string | undefined>(undefined);

export function CollectionView(props: Omit<ComponentProps<typeof Collection>, 't' | 'DialogX'>) {
  return <Collection {...props} target={useContext(ViewTargetRow)} t={useT()} DialogX={DialogX} />;
}

export function PageDialog({ close, ...props }: Omit<ComponentProps<typeof Dialog>, 'DialogX' | 'binding'>) {
  const ref = useRef<HTMLDialogElement>(null);
  const dialog = useNativeDialog({ open: true, title: props.title, onClose: close, ref, agentHandle: false }, {
    // showModal() focuses the first button (Close), so typing was lost; start in the first field instead.
    initialFocus: () => ref.current?.querySelector<HTMLElement>('input, select, textarea')?.focus(),
  });
  const { ref: element, onCancel } = dialog.props;
  return <Dialog {...props} close={close} DialogX={DialogX} binding={{ ref: element, onCancel }} />;
}

export function ViewTable(props: Omit<ComponentProps<typeof Table>, 'formats' | 'useTaskTableWindow'>) {
  return <Table {...props} formats={useFormats()} useTaskTableWindow={useTaskTableWindow} />;
}

async function listSources(kind: OfficeKind, query: string) {
  const bridge = readBridge({ win: window })?.views;
  return bridge ? requestViewEffect(bridge, { type: 'office', command: { type: 'list', kind, search: query } }) : [];
}

export function EmbeddedSource(props: Omit<ComponentProps<typeof Source>, 't' | 'list'>) {
  return <Source {...props} t={useT()} list={listSources} />;
}

function usePickerDecks(enabled: boolean) {
  return useDeckList(enabled ? readBridge({ win: window })?.decks : undefined);
}

/** Only read-only tools can feed a view: it refreshes without a card. */
async function listTools(): Promise<DataTool[]> {
  const servers = await readBridge({ win: window })?.mcp?.list() ?? [];
  return servers.flatMap(({ id, label, tools }) => tools.filter(({ access }) => access === 'read')
    .map(({ name }) => ({ id, tool: name, label: `${label}: ${name}` })));
}

const AssetPicker = lazy(loadAssetPicker);

function ImageField({ reference, alt, choose }: ComponentProps<NonNullable<BlockSources['ImageField']>>) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const library = readBridge({ win: window })?.library;
  const chosen = reference !== noImage;
  // The picker is a dialog inside the editor's dialog: without this, closing it closes the editor too.
  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const dialogEvents = { onCancel: stop, onClose: stop };
  return <div {...dialogEvents}>
    {chosen ? <LibraryImage reference={reference as `LIB:${string}`} alt={alt} /> : <p>{t('No image chosen yet.')}</p>}
    <button type="button" className="difm-button" disabled={!library} onClick={() => setPicking(true)}>{t(chosen ? 'Change image' : 'Choose a Library image')}</button>
    {picking && library && <Suspense fallback={null}>
      <AssetPicker ui={documentsUi} bridge={{ library }} chart={false} onSelect={choose} onClose={() => setPicking(false)} />
    </Suspense>}
  </div>;
}

export function useBlockSources(): BlockSources {
  const [widgets, setWidgets] = useState<BlockSources['widgets']>([]);
  useEffect(() => {
    // Without a widget's schema its settings stay a JSON box, and the main process still checks them on save.
    void readBridge({ win: window })?.views?.request({ type: 'widgetSearch' })
      .then(setWidgets, (error: unknown) => { console.warn('[difm]', 'widget.search', error instanceof Error ? 'error' : 'rejection'); });
  }, []);
  return { widgets, listTools, ImageField };
}

/** The canvas editor also passes a `t`; the fields always use the app's translator. */
export function BlockFields(props: Omit<ComponentProps<typeof Fields>, 't'> & Partial<Pick<ComponentProps<typeof Fields>, 't'>>) {
  return <Fields {...props} t={useT()} />;
}

export function ViewEditor(props: Omit<ComponentProps<typeof Editor>, 'ui'>) {
  return <Editor {...props} ui={{ t: useT(), useDeckList: usePickerDecks, useBlockSources, WorkspaceDialog, DialogForm }} />;
}
