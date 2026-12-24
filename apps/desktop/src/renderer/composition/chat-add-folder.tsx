import { useT } from '@jini-ai/ui';
import { AddFolderButton, type AddFolderUi } from '@difm/library-media/react';
import { readBridge } from '../bridge.ts';
import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

const ui: AddFolderUi = {
  useT, DialogForm, WorkspaceDialog,
  folders: async () => (await readBridge({ win: window })?.files?.request({ type: 'snapshot' }))?.folders ?? [],
};
export function ChatAddFolder(props: Omit<Parameters<typeof AddFolderButton>[0], 'ui'>) {
  return <AddFolderButton {...props} ui={ui} />;
}
