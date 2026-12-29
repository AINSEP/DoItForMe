import { useT } from '@jini-ai/ui';
import { createContext, useContext, useEffect, useState, type ComponentProps } from 'react';
import type { OfficeKind } from '@difm/contracts';
import { CollectionView as Collection, EmbeddedSource as Source, PageDialog as Dialog,
  ViewEditor as Editor, ViewTable as Table, BlockFields as Fields, type BlockSources, type DataTool } from '@difm/views-design/react';
import { useTaskTableWindow } from './page-check.ts';
import { useDeckList } from '@difm/documents/react';
import { readBridge } from '../bridge.ts';
import { requestViewEffect } from './command-effects.ts';
import { useFormats } from '../i18n/index.ts';
import { DialogForm, DialogX, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

export const ViewTargetRow = createContext<string | undefined>(undefined);

export function CollectionView(props: Omit<ComponentProps<typeof Collection>, 't' | 'DialogX'>) {
  return <Collection {...props} target={useContext(ViewTargetRow)} t={useT()} DialogX={DialogX} />;
}

export function PageDialog({ close, ...props }: Omit<ComponentProps<typeof Dialog>, 'DialogX'>) {
  return <Dialog {...props} close={close} DialogX={DialogX} />;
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

export function useBlockSources(): BlockSources {
  const [widgets, setWidgets] = useState<BlockSources['widgets']>([]);
  useEffect(() => {
    // Without a widget's schema its settings stay a JSON box, and the main process still checks them on save.
    void readBridge({ win: window })?.views?.request({ type: 'widgetSearch' })
      .then(setWidgets, (error: unknown) => { console.warn('[difm]', 'widget.search', error instanceof Error ? 'error' : 'rejection'); });
  }, []);
  return { widgets, listTools };
}

/** The canvas editor passes the translator it was given; other callers get the app's. */
export function BlockFields({ t, ...props }: Omit<ComponentProps<typeof Fields>, 't'> & Partial<Pick<ComponentProps<typeof Fields>, 't'>>) {
  const own = useT();
  return <Fields {...props} t={t ?? own} />;
}

export function ViewEditor(props: Omit<ComponentProps<typeof Editor>, 'ui'>) {
  return <Editor {...props} ui={{ t: useT(), useDeckList: usePickerDecks, useBlockSources, WorkspaceDialog, DialogForm }} />;
}
