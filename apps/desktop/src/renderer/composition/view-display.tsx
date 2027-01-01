import { useNativeDialog } from '@jini-ai/ui-kit/react/native';
import { useRef, type ComponentProps } from 'react';
import { PageDialog as Dialog, ViewTable as Table } from '@difm/views-design/react';
import { DialogX } from '../shared/WorkspaceDialog.tsx';
import { useTaskTableWindow } from './page-check.ts';
import { useFormats } from '../i18n/index.ts';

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
