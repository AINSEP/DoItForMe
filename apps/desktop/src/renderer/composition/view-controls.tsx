import { useT } from '@jini-ai/ui';
import { createContext, useContext, type ComponentProps } from 'react';
import type { OfficeKind } from '@difm/contracts';
import { CollectionView as Collection, EmbeddedSource as Source, PageDialog as Dialog,
  ViewEditor as Editor, ViewTable as Table } from '@difm/views-design/react';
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

export function ViewEditor(props: Omit<ComponentProps<typeof Editor>, 'ui'>) {
  return <Editor {...props} ui={{ t: useT(), useDeckList: usePickerDecks, WorkspaceDialog, DialogForm }} />;
}
