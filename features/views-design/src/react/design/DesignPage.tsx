import { useState, type ComponentType, type ReactNode } from 'react';
import type { BoardSummary, DesignBridge } from '@difm/contracts';
import type { Formats } from '../types.ts';
import { designError } from '../../core/errors.ts';
import { boardIdFromHash, designHash } from '@difm/contracts';

export type DesignUi = {
  formats: Formats;
  addSamples: () => Promise<{ route: string }>;
  createBoard: (input: { title: string }) => Promise<{ id: string }>;
  renameBoard: (input: { id: string; title: string }) => Promise<unknown>;
  trashBoard: (input: { id: string }) => Promise<unknown>;
  IconButton: ComponentType<{ label: string; icon: string; className?: string; disabled?: boolean; children?: ReactNode; onClick: () => void }>;
  EmptyState: ComponentType<{ title: string; hint: string; action?: ReactNode }>;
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

function BoardTiles({ ui, boards, sampleButton, rename, remove }: { sampleButton: ReactNode; ui: DesignUi; boards: BoardSummary[]; rename: (board: BoardSummary) => void; remove: (id: string) => void }) {
  const { EmptyState, formats: { t } } = ui;
  if (!boards.length) return <EmptyState title={t('No boards yet')} hint={t('Not sure where to start?')} action={sampleButton} />;
  return <ul>{boards.map((board) => <BoardTile ui={ui} key={board.id} board={board} rename={() => rename(board)} remove={() => remove(board.id)} />)}</ul>;
}

function useAddSamples(ui: DesignUi, setProblem: (message: string) => void) {
  const [adding, setAdding] = useState(false);
  const add = async () => {
    if (adding) return;
    setAdding(true);
    setProblem('');
    try {
      const { route } = await ui.addSamples();
      location.hash = route;
    } catch (reason) {
      setProblem(designError(reason, 'Could not add sample designs.'));
    } finally { setAdding(false); }
  };
  return { adding, add };
}

function BoardListBody({ ui, boards, error, sampleButton, rename, remove }: {
  ui: DesignUi; boards?: BoardSummary[]; error: string; sampleButton: ReactNode; rename: (board: BoardSummary) => void; remove: (id: string) => void;
}) {
  if (!boards) return error ? null : <p role="status">{ui.formats.t('Loading boards…')}</p>;
  return <BoardTiles {...{ ui, boards, sampleButton, rename, remove }} />;
}

function BoardList({ bridge, ui, useAddSamplesHook = useAddSamples }: { bridge: DesignBridge; ui: DesignUi; useAddSamplesHook?: typeof useAddSamples }) {
  const { PageHeading, IconButton, TitleDialog, formats: { t } } = ui;
  const { value: boards, error } = ui.useBoardList(bridge);
  const [edit, setEdit] = useState<Edit>();
  const [problem, setProblem] = useState('');
  const { adding, add } = useAddSamplesHook(ui, setProblem);
  const sampleLabel = t('Add sample designs');
  const sampleButton = <IconButton className="difm-button is-tonal" icon="palette-line" label={sampleLabel}
    disabled={adding} onClick={() => { void add(); }}>{sampleLabel}</IconButton>;
  const remove = (id: string) => {
    setProblem('');
    ui.trashBoard({ id }).catch((reason: unknown) => setProblem(designError(reason, 'Could not move the board to Trash.')));
  };
  const message = problem || error;
  return <section className="difm-design-list">
    <PageHeading title={t('Design')} actions={<>{boards?.length !== 0 && sampleButton}<IconButton className="difm-button is-primary" icon="add-line" label={t('New board')} onClick={() => setEdit({ kind: 'create' })} /></>} />
    {message && <p role="alert">{t(message)}</p>}
    <BoardListBody {...{ ui, boards, error, sampleButton, remove }} rename={(board) => setEdit({ kind: 'rename', board })} />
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
