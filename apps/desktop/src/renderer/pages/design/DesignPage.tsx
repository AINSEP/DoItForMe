import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useState, type ReactNode } from 'react';
import type { BoardSummary, DesignBridge } from '../../../contracts/design.ts';
import { IconButton } from '../../components/IconButton.tsx';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { BoardView } from './BoardView.tsx';
import { TitleDialog } from './DesignDialogs.tsx';
import { designError, useBoardList } from './live-design.ts';
import { boardIdFromHash, designHash } from './routes.ts';
import './design.css';

type Edit = { kind: 'create' } | { kind: 'rename'; board: BoardSummary };

function BoardTile({ board, rename, remove }: { board: BoardSummary; rename: () => void; remove: () => void }) {
  const { number, t } = useFormats();
  return <li className="difm-design-tile">
    <a href={designHash(board.id)}>
      <div className="difm-design-tile-cover">{board.cover ? <img src={board.cover} alt="" /> : <span>{board.title.slice(0, 1).toUpperCase()}</span>}</div>
      <strong>{board.title}</strong>
    </a>
    <div className="difm-design-tile-detail">
      <span>{t(board.screenCount === 1 ? '{count} screen' : '{count} screens', { count: number(board.screenCount) })}</span>
      <IconButton label={t('Rename board')} icon="edit-line" onClick={rename} />
      <IconButton label={t('Move board to Trash')} icon="delete-bin-line" onClick={remove} />
    </div>
  </li>;
}

function BoardListContent({ boards, error, sampleButton, rename, remove }: {
  boards: BoardSummary[] | undefined; error: string; sampleButton: ReactNode; rename: (board: BoardSummary) => void; remove: (id: string) => void;
}) {
  const t = useT();
  if (!boards) return error ? null : <p role="status">{t('Loading boards…')}</p>;
  if (!boards.length) return <EmptyState title={t('No boards yet')} hint={t('Not sure where to start?')} action={sampleButton} />;
  return <ul>{boards.map((board) => <BoardTile key={board.id} board={board} rename={() => rename(board)} remove={() => remove(board.id)} />)}</ul>;
}

function useAddSampleBoard(bridge: DesignBridge, setProblem: (message: string) => void) {
  const [adding, setAdding] = useState(false);
  const add = async () => {
    if (adding) return;
    setAdding(true);
    setProblem('');
    try {
      const { route } = await bridge.request({ type: 'board-add-samples' });
      location.hash = route;
    } catch {
      setProblem('Could not add sample designs.');
    } finally { setAdding(false); }
  };
  return { adding, add };
}

function BoardList({ bridge }: { bridge: DesignBridge }) {
  const t = useT();
  const { value: boards, error } = useBoardList(bridge);
  const [edit, setEdit] = useState<Edit>();
  const [problem, setProblem] = useState('');
  const { adding, add } = useAddSampleBoard(bridge, setProblem);
  const sampleLabel = t('Add sample designs');
  const sampleButton = <IconButton className="difm-button is-tonal" icon="palette-line" label={sampleLabel} disabled={adding} onClick={() => { void add(); }}>
    {sampleLabel}
  </IconButton>;
  const remove = (id: string) => {
    setProblem('');
    bridge.request({ type: 'board-delete', id }).catch((reason: unknown) => setProblem(designError(reason, 'Could not move the board to Trash.')));
  };
  return <section className="difm-design-list">
    <PageHeading title={t('Design')} actions={<>
      {boards?.length !== 0 && sampleButton}
      <IconButton className="difm-button is-primary" icon="add-line" label={t('New board')} onClick={() => setEdit({ kind: 'create' })} />
    </>} />
    {(error || problem) && <p role="alert">{t(problem || error)}</p>}
    <BoardListContent boards={boards} error={error} sampleButton={sampleButton} rename={(board) => setEdit({ kind: 'rename', board })} remove={remove} />
    {edit?.kind === 'create' && <TitleDialog onClose={() => setEdit(undefined)} onSave={async (title) => {
      const { id } = await bridge.request({ type: 'board-create', title });
      location.hash = designHash(id);
    }} />}
    {edit?.kind === 'rename' && <TitleDialog title={edit.board.title} onClose={() => setEdit(undefined)} onSave={async (title) => {
      await bridge.request({ type: 'board-rename', id: edit.board.id, title });
    }} />}
  </section>;
}

export default function DesignPage({ bridge, itemId }: { bridge?: DesignBridge; itemId?: string }) {
  const t = useT();
  const [id, setId] = useState(() => boardIdFromHash(location.hash));
  useEffect(() => {
    const read = () => setId(boardIdFromHash(location.hash));
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!bridge) return <p role="status">{t('Design is unavailable.')}</p>;
  const item = itemId ?? id;
  return item ? <BoardView key={item} bridge={bridge} id={item} /> : <BoardList bridge={bridge} />;
}
