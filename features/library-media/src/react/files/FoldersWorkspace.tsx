import type { FilesUi } from './ui.js';
import { useState } from 'react';
import { useT } from '@jini-ai/ui';
import type { ConversationBridge } from '@difm/contracts';
import type { TasksBridge } from '@difm/contracts';
import type { FolderTreePreferences } from '@difm/contracts';
import { useFileAction, type FilesPorts } from './use-files.js';
import { AddPage } from './AddPage.js';
import FilesPage from './FilesPage.js';
import { FileTabs, type WorkspaceTab } from './FileTabs.js';
import { useFileTabs } from './use-file-tabs.js';
import { ViewerPage } from './ViewerPage.js';
import type { ViewerEditors } from './FilePreview.js';
import type { ViewerSession } from './viewer-session.js';

const tabLabels: Record<WorkspaceTab, string> = { folders: 'Folders', add: 'Add', viewer: 'Viewer' };

function currentTab(session: ViewerSession): WorkspaceTab {
  if (session.viewing) return 'viewer';
  return session.place?.add ? 'add' : 'folders';
}

type PageProps = {
  ui: FilesUi; ports: FilesPorts; session: ViewerSession; editors: ViewerEditors; tasks?: TasksBridge; conversations?: ConversationBridge;
};

function WorkspacePage({ tab, back, useTHook, ...page }: PageProps & { tab: WorkspaceTab; back: () => void; useTHook: typeof useT }) {
  const { ui, ports, session } = page;
  if (tab === 'viewer') return <ViewerPage {...page} useTHook={useTHook} back={back} />;
  if (tab === 'add') return <AddPage ui={ui} ports={ports} folderId={session.folderId} />;
  return <FilesPage ui={ui} ports={ports} folderId={session.folderId} reveal={session.place?.item} />;
}

export function FoldersWorkspace({ useTHook = useT, useFileActionHook = useFileAction, useFileTabsHook = useFileTabs, ports, session, editors, tasks, conversations, tree, ui }: {
  tree: FolderTreePreferences;
} & PageProps & { useTHook?: typeof useT; useFileActionHook?: typeof useFileAction; useFileTabsHook?: typeof useFileTabs }) {
  const t = useTHook();
  const action = useFileActionHook();
  const model = useFileTabsHook({ ports, session, action });
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const { files } = ports;
  const { folderId } = session;
  const tab = currentTab(session);
  const name = session.file?.entry?.name ?? t(tabLabels[tab]);
  const back = (fromViewer: boolean) => action.run(async () => {
    await files.run({ type: 'back', fromViewer, folderId, key: session.file?.entry?.key });
  });
  const choose = (next: 'folders' | 'add') => {
    if (next === tab) return;
    if (next === 'folders' && session.viewing) void back(false);
    else void action.run(async () => { await files.run({ type: 'open', folderId, target: next === 'add' ? 'add' : undefined }); });
  };
  return <div className="difm-folders-workspace" {...ui.pageContext.tab(tab)} {...ui.pageContext.folderTree(tree.width)}>
    <FileTabs tab={tab} model={model} choose={choose} tools={<div className="difm-file-tools" ref={setSlot} />} />
    {action.error && <p className="difm-folders-notice" role="alert">{t(action.error)}</p>}
    <div className="difm-folders-tab-content" role="tabpanel" aria-label={name}>
      <ui.FileToolsSlot value={slot}>
        <WorkspacePage {...{ ui, ports, session, editors, tasks, conversations, tab, useTHook }} back={() => void back(true)} />
      </ui.FileToolsSlot>
    </div>
  </div>;
}
