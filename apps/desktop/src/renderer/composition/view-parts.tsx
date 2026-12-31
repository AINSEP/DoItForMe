import type { ComponentProps } from 'react';
import { PageDialog as Dialog, ViewTable as Table } from '@difm/views-design/react';
import { useTaskTableWindow } from './page-check.ts';
import { useFormats } from '../i18n/index.ts';
import { DialogX } from '../shared/WorkspaceDialog.tsx';

export function PageDialog({ close, ...props }: Omit<ComponentProps<typeof Dialog>, 'DialogX'>) {
  return <Dialog {...props} close={close} DialogX={DialogX} />;
}

export function ViewTable(props: Omit<ComponentProps<typeof Table>, 'formats' | 'useTaskTableWindow'>) {
  return <Table {...props} formats={useFormats()} useTaskTableWindow={useTaskTableWindow} />;
}
