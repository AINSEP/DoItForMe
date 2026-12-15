import type { FilesUi } from './ui.js';
import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { ConversationBridge } from '@difm/contracts';
import type { TasksBridge } from '@difm/contracts';
import type { FolderTreePreferences } from '@difm/contracts';
import { useFileAction, type FilesPorts } from './use-files.js';
import FilesPage from './FilesPage.js';
import { ViewerPage } from './ViewerPage.js';
import type { ViewerEditors } from './FilePreview.js';
import type { ViewerSession } from './viewer-session.js';

export function FoldersWorkspace({ useTHook = useT, useFileActionHook = useFileAction, ports, session, editors, tasks, conversations, tree, ui }: {
  ui: FilesUi;
  ports: FilesPorts; session: ViewerSession; editors: ViewerEditors; tasks?: TasksBridge; conversations?: ConversationBridge; tree: FolderTreePreferences;
} & { useTHook?: typeof useT; useFileActionHook?: typeof useFileAction }) {
  const t = useTHook();
  const action = useFileActionHook();
  const { files } = ports;
  const back = (fromViewer: boolean) => void action.run(async () => {
    await files.run({ type: 'back', fromViewer, folderId: session.folderId, key: session.file?.entry?.key });
  });
  return <div className="difm-folders-workspace" {...ui.pageContext.tab(session.viewing ? 'viewer' : 'folders')} {...ui.pageContext.folderTree(tree.width)}>
    <div className="difm-folders-tabs">
      <TabBar ariaLabel={t('Folders workspace')} activeId={session.viewing ? 'viewer' : 'folders'} tabs={[
        { id: 'folders', label: t('Folders'), icon: <Glyph name="folder-3-line" size={16} /> },
        { id: 'viewer', label: t('Viewer'), icon: <Glyph name="file-text-line" size={16} /> },
      ]} onChange={(id) => {
        if (id === 'folders' && session.viewing) back(false);
        if (id === 'viewer' && !session.viewing) void action.run(async () => {
          await files.run({ type: 'open', key: session.lastKey, folderId: session.folderId, target: 'viewer' });
        });
      }} />
    </div>
    {action.error && <p className="difm-folders-notice" role="alert">{t(action.error)}</p>}
    <div className="difm-folders-tab-content" role="tabpanel" aria-label={t(session.viewing ? 'Viewer' : 'Folders')}>
      {session.viewing ? <ViewerPage ui={ui} useTHook={useTHook} session={session} ports={ports} editors={editors} tasks={tasks} conversations={conversations} back={() => back(true)} />
        : <FilesPage ui={ui} ports={ports} folderId={session.folderId} reveal={session.place?.item} />}
    </div>
  </div>;
}
