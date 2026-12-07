import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { pageFolderTree, pageTab } from '../../first-call/renderer/index.ts';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import type { ConversationBridge } from '../../../contracts/bridge.ts';
import type { TasksBridge } from '../../../contracts/tasks.ts';
import type { FolderTreePreferences } from '../../../contracts/file-layout.ts';
import { useFileAction, type FilesPorts } from './use-files.ts';
import FilesPage from './FilesPage.tsx';
import { ViewerPage } from './ViewerPage.tsx';
import type { ViewerEditors } from './FilePreview.tsx';
import type { ViewerSession } from './viewer-session.ts';

export function FoldersWorkspace({ ports, session, editors, tasks, conversations, tree }: {
  ports: FilesPorts; session: ViewerSession; editors: ViewerEditors; tasks?: TasksBridge; conversations?: ConversationBridge; tree: FolderTreePreferences;
}) {
  const t = useT();
  const action = useFileAction();
  const { files } = ports;
  const back = () => void action.run(async () => {
    await files.request({ type: 'back', folderId: session.folderId, key: session.file?.entry?.key });
  });
  return <div className="difm-folders-workspace" {...pageTab(session.viewing ? 'viewer' : 'folders')} {...pageFolderTree(tree.width)}>
    <div className="difm-folders-tabs">
      <TabBar ariaLabel={t('Folders workspace')} activeId={session.viewing ? 'viewer' : 'folders'} tabs={[
        { id: 'folders', label: t('Folders'), icon: <Glyph name="folder-3-line" size={16} /> },
        { id: 'viewer', label: t('Viewer'), icon: <Glyph name="file-text-line" size={16} /> },
      ]} onChange={(id) => {
        if (id === 'folders' && session.viewing) back();
        if (id === 'viewer' && !session.viewing) void action.run(async () => {
          await files.request({ type: 'open', key: session.lastKey, folderId: session.folderId, target: 'viewer' });
        });
      }} />
    </div>
    {action.error && <p className="difm-folders-message" role="alert">{t(action.error)}</p>}
    <div className="difm-folders-tab-content" role="tabpanel" aria-label={t(session.viewing ? 'Viewer' : 'Folders')}>
      {session.viewing ? <ViewerPage session={session} ports={ports} editors={editors} tasks={tasks} conversations={conversations} back={back} />
        : <FilesPage ports={ports} folderId={session.folderId} reveal={session.place?.item} tree={tree} />}
    </div>
  </div>;
}
