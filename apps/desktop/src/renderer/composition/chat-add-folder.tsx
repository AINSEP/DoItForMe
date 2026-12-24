import { useT } from '@jini-ai/ui';
import { AddFolderButton, type AddFolderUi } from '@difm/library-media/react';
import { bindFilesActions, readBridge } from '../bridge.ts';
import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

const ui: AddFolderUi = {
  useT, DialogForm, WorkspaceDialog,
  folders: async () => {
    const files = readBridge({ win: window })?.files;
    return files ? (await bindFilesActions(files).run({ type: 'snapshot' })).folders : [];
  },
};
export function ChatAddFolder(props: Omit<Parameters<typeof AddFolderButton>[0], 'ui'>) {
  return <AddFolderButton {...props} ui={ui} />;
}
