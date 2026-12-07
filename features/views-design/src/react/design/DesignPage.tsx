import { useState, type ComponentType } from 'react';
import type { BoardSummary, DesignBridge } from '@difm/contracts';
import type { Formats } from '../types.ts';
import { designError } from '../../core/errors.ts';
import { boardIdFromHash, designHash } from '@difm/contracts';

export type DesignUi = {
  formats: Formats;
  createBoard: (input: { title: string }) => Promise<{ id: string }>;
  renameBoard: (input: { id: string; title: string }) => Promise<unknown>;
  trashBoard: (input: { id: string }) => Promise<unknown>;
  IconButton: ComponentType<{ label: string; icon: string; className?: string; onClick: () => void }>;
  EmptyState: ComponentType<{ title: string; hint: string }>;
  PageHeading: ComponentType<{ title: string; actions: React.ReactNode }>;
  BoardView: ComponentType<{ bridge: DesignBridge; id: string }>;
  TitleDialog: ComponentType<{ title?: string; onClose: () => void; onSave: (title: string) => Promise<void> }>;
  useBoardList: (bridge: DesignBridge) => { value?: BoardSummary[]; error: string };
};
type Edit = { kind: 'create' } | { kind: 'rename'; board: BoardSummary };

function BoardTile({ ui, board, rename, remove }: { ui: DesignUi; board: BoardSummary; rename: () => void; remove: () => void }) {
  const { IconButton, formats: { number, t } } = ui;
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

function BoardTiles({ ui, boards, rename, remove }: { ui: DesignUi; boards: BoardSummary[]; rename: (board: BoardSummary) => void; remove: (id: string) => void }) {
  const { EmptyState, formats: { t } } = ui;
  if (!boards.length) return <EmptyState title={t('No boards yet')} hint={t('Create a board, or ask the assistant to design an app or a website.')} />;
  return <ul>{boards.map((board) => <BoardTile ui={ui} key={board.id} board={board} rename={() => rename(board)} remove={() => remove(board.id)} />)}</ul>;
}

function BoardList({ bridge, ui }: { bridge: DesignBridge; ui: DesignUi }) {
  const { PageHeading, IconButton, TitleDialog, formats: { t } } = ui;
  const { value: boards, error } = ui.useBoardList(bridge);
  const [edit, setEdit] = useState<Edit>();
  const [problem, setProblem] = useState('');
  const remove = (id: string) => {
    setProblem('');
    ui.trashBoard({ id }).catch((reason: unknown) => setProblem(designError(reason, 'Could not move the board to Trash.')));
  };
  return <section className="difm-design-list">
    <PageHeading title={t('Design')} actions={<IconButton className="difm-button is-primary" icon="add-line" label={t('New board')} onClick={() => setEdit({ kind: 'create' })} />} />
    {(error || problem) && <p role="alert">{t(problem || error)}</p>}
    {boards ? <BoardTiles ui={ui} boards={boards} rename={(board) => setEdit({ kind: 'rename', board })} remove={remove} />
      : !error && <p role="status">{t('Loading boards…')}</p>}
    {edit?.kind === 'create' && <TitleDialog onClose={() => setEdit(undefined)} onSave={async (title) => {
      const { id } = await ui.createBoard({ title });
      location.hash = designHash(id);
    }} />}
    {edit?.kind === 'rename' && <TitleDialog title={edit.board.title} onClose={() => setEdit(undefined)} onSave={async (title) => {
      await ui.renameBoard({ id: edit.board.id, title });
    }} />}
  </section>;
}

export function DesignPage({ bridge, itemId, hash, ui }: { bridge?: DesignBridge; itemId?: string; hash: string; ui: DesignUi }) {
  const { BoardView, formats: { t } } = ui;
  if (!bridge) return <p role="status">{t('Design is unavailable.')}</p>;
  const item = itemId ?? boardIdFromHash(hash);
  return item ? <BoardView key={item} bridge={bridge} id={item} /> : <BoardList bridge={bridge} ui={ui} />;
}
