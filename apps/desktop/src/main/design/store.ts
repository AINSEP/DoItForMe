import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  defaultStyleGuide, frameSizes, styleGuide, type BoardSummary, type DesignAsset, type DesignBoard, type DesignScreen,
  type DeviceFrame, type ScreenMark, type SketchSpec, type StyleGuide,
} from '../../contracts/design.ts';
import { liveRecord, type TrashService } from '../trash/service.ts';
import { registerTrashTable } from '../trash/sql.ts';

const schema = `
  CREATE TABLE IF NOT EXISTS design_boards (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, revision INTEGER NOT NULL, style TEXT NOT NULL,
    sketch TEXT NOT NULL, marks TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS design_screens (
    id TEXT PRIMARY KEY, board_id TEXT NOT NULL, title TEXT NOT NULL, frame TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL,
    width REAL NOT NULL, html TEXT NOT NULL, css TEXT NOT NULL, revision INTEGER NOT NULL, marks TEXT NOT NULL,
    thumbnail TEXT, thumb_revision INTEGER, sort INTEGER NOT NULL, content_height REAL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS design_screens_board ON design_screens(board_id, sort);
  CREATE TABLE IF NOT EXISTS design_assets (
    id TEXT PRIMARY KEY, board_id TEXT NOT NULL, label TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL,
    width REAL NOT NULL, height REAL NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS design_markups (
    id TEXT PRIMARY KEY, board_id TEXT NOT NULL, screen_id TEXT NOT NULL, data TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL
  ) STRICT;
`;

type BoardRow = { id: string; title: string; revision: number; style: string; sketch: string; marks: string };
type ScreenRow = Omit<DesignScreen, 'marks' | 'height' | 'contentHeight' | 'thumbnailRevision'> & { marks: string; thumbRevision: number | null; contentHeight: number | null };
export type NewScreen = { boardId: string; title: string; frame: DeviceFrame; html: string; css: string; x: number; y: number; width?: number };
export type NewBoard = { title: string; style?: StyleGuide; screens?: readonly Omit<NewScreen, 'boardId'>[]; marks?: readonly SketchSpec[] };
export type ScreenPatch = Partial<Pick<DesignScreen, 'title' | 'frame' | 'html' | 'css' | 'x' | 'y' | 'width'>>;

const screenColumns = `id, title, frame, x, y, width, html, css, revision, marks, thumb_revision AS thumbRevision, content_height AS contentHeight`;

/** The measured page height, kept between the viewport and the frame's maximum (a frame change resets it). */
export function contentHeightOf(frame: DeviceFrame, measured: number | null | undefined) {
  const size = frameSizes[frame];
  return Math.min(size.maxHeight, Math.max(size.height, measured ?? size.height));
}

function toScreen(row: ScreenRow): DesignScreen {
  const { thumbRevision, marks, contentHeight: measured, ...rest } = row;
  const contentHeight = contentHeightOf(row.frame, measured);
  return { ...rest, height: row.width * contentHeight / frameSizes[row.frame].width, contentHeight,
    marks: JSON.parse(marks) as ScreenMark[], thumbnailRevision: thumbRevision };
}

/** Boards made before screens grew to their content height get the column. */
function migrate(db: DatabaseSync) {
  const columns = db.prepare('PRAGMA table_info(design_screens)').all() as { name: string }[];
  if (!columns.some(({ name }) => name === 'content_height')) db.exec('ALTER TABLE design_screens ADD COLUMN content_height REAL');
}

function statements(db: DatabaseSync, trash: TrashService | undefined) {
  const live = trash ? liveRecord('designBoard', 'design_boards.id') : '1';
  const liveListed = trash ? liveRecord('designBoard', 'b.id') : '1';
  return {
    board: db.prepare(`SELECT id, title, revision, style, sketch, marks FROM design_boards WHERE id = ? AND ${live}`),
    list: db.prepare(`SELECT b.id, b.title, b.revision, b.updated AS updatedAt,
      (SELECT count(*) FROM design_screens s WHERE s.board_id = b.id) AS screenCount,
      (SELECT thumbnail FROM design_screens s WHERE s.board_id = b.id ORDER BY sort LIMIT 1) AS cover
      FROM design_boards b WHERE ${liveListed} ORDER BY updated DESC`),
    insertBoard: db.prepare('INSERT INTO design_boards VALUES (?, ?, 1, ?, ?, ?, ?, ?)'),
    touch: db.prepare('UPDATE design_boards SET revision = revision + 1, updated = ? WHERE id = ?'),
    setBoard: db.prepare('UPDATE design_boards SET title = ?, style = ?, sketch = ?, marks = ? WHERE id = ?'),
    screens: db.prepare(`SELECT ${screenColumns} FROM design_screens WHERE board_id = ? ORDER BY sort`),
    screen: db.prepare(`SELECT ${screenColumns} FROM design_screens WHERE id = ? AND board_id = ?`),
    insertScreen: db.prepare(`INSERT INTO design_screens VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL, NULL,
      (SELECT coalesce(max(sort), 0) + 1 FROM design_screens WHERE board_id = ?), NULL)`),
    updateScreen: db.prepare(`UPDATE design_screens SET title = ?, frame = ?, x = ?, y = ?, width = ?, html = ?, css = ?, marks = ?,
      content_height = CASE WHEN frame = ? THEN content_height END, revision = revision + 1 WHERE id = ?`),
    move: db.prepare('UPDATE design_screens SET x = ?, y = ?, width = ? WHERE id = ? AND board_id = ?'),
    removeScreen: db.prepare('DELETE FROM design_screens WHERE id = ? AND board_id = ?'),
    thumbnail: db.prepare('SELECT thumbnail, thumb_revision AS revision, revision AS current FROM design_screens WHERE id = ? AND board_id = ?'),
    setThumbnail: db.prepare('UPDATE design_screens SET thumbnail = ?, thumb_revision = ?, content_height = coalesce(?, content_height) WHERE id = ? AND revision = ?'),
    assets: db.prepare('SELECT id, label, mime, data AS dataUrl, width, height FROM design_assets WHERE board_id = ?'),
    insertAsset: db.prepare('INSERT INTO design_assets VALUES (?, ?, ?, ?, ?, ?, ?)'),
    insertMarkup: db.prepare('INSERT INTO design_markups VALUES (?, ?, ?, ?, ?, ?)'),
    markup: db.prepare('SELECT data, note FROM design_markups WHERE board_id = ? AND screen_id = ? ORDER BY created DESC LIMIT 1'),
    purgeChildren: [db.prepare('DELETE FROM design_screens WHERE board_id = ?'), db.prepare('DELETE FROM design_assets WHERE board_id = ?'),
      db.prepare('DELETE FROM design_markups WHERE board_id = ?')],
  };
}

type Statements = ReturnType<typeof statements>;

function insertScreen(sql: Statements, screen: NewScreen) {
  const id = randomUUID();
  const { boardId, title, frame, x, y, html, css, width = frameSizes[frame].width } = screen;
  sql.insertScreen.run(id, boardId, title, frame, x, y, width, html, css, '[]', boardId);
  return id;
}

function boardReads(sql: Statements) {
  const row = (id: string) => {
    const found = sql.board.get(id) as BoardRow | undefined;
    if (!found) throw new Error('This design board is unavailable.');
    return found;
  };
  const screens = (boardId: string) => (sql.screens.all(boardId) as ScreenRow[]).map(toScreen);
  const screen = (boardId: string, screenId: string) => {
    const found = sql.screen.get(screenId, boardId) as ScreenRow | undefined;
    if (!found) throw new Error('This screen is unavailable. Read the board again with design.board.open.');
    return toScreen(found);
  };
  const get = (id: string): DesignBoard => {
    const { title, revision, style, sketch, marks } = row(id);
    return { id, title, revision, style: JSON.parse(style) as StyleGuide, screens: screens(id), sketch: JSON.parse(sketch) as unknown[],
      marks: JSON.parse(marks) as SketchSpec[], assets: sql.assets.all(id) as DesignAsset[] };
  };
  const list = () => sql.list.all() as BoardSummary[];
  return { row, screens, screen, get, list };
}

function boardWrites(db: DatabaseSync, sql: Statements, reads: ReturnType<typeof boardReads>, changed: () => void) {
  const touch = (id: string) => { sql.touch.run(Date.now(), id); changed(); };
  const setBoard = (id: string, patch: Partial<Pick<DesignBoard, 'title' | 'style' | 'sketch' | 'marks'>>) => {
    const current = reads.row(id);
    sql.setBoard.run(patch.title ?? current.title, patch.style ? JSON.stringify(patch.style) : current.style,
      patch.sketch ? JSON.stringify(patch.sketch) : current.sketch, patch.marks ? JSON.stringify(patch.marks) : current.marks, id);
    touch(id);
  };
  const create = ({ title, style, screens = [], marks = [] }: NewBoard) => {
    const id = randomUUID();
    const now = Date.now();
    db.exec('SAVEPOINT design_create');
    try {
      sql.insertBoard.run(id, title, JSON.stringify(styleGuide.parse(style ?? defaultStyleGuide)), '[]', JSON.stringify(marks), now, now);
      for (const screen of screens) insertScreen(sql, { ...screen, boardId: id });
      db.exec('RELEASE design_create');
    } catch (error) {
      db.exec('ROLLBACK TO design_create; RELEASE design_create');
      throw error;
    }
    changed();
    return { id, title };
  };
  const addMarks = (id: string, specs: SketchSpec[]) => {
    const marks = JSON.parse(reads.row(id).marks) as SketchSpec[];
    setBoard(id, { marks: [...marks, ...specs].slice(-2000) });
  };
  return { touch, setBoard, create, addMarks };
}

function screenWrites(sql: Statements, reads: ReturnType<typeof boardReads>, touch: (id: string) => void) {
  const add = (screen: NewScreen) => {
    reads.row(screen.boardId);
    const id = insertScreen(sql, screen);
    touch(screen.boardId);
    return reads.screen(screen.boardId, id);
  };
  const update = (boardId: string, screenId: string, patch: ScreenPatch & { marks?: ScreenMark[] }) => {
    // Fields the caller left out arrive as undefined; they keep the stored value.
    const given = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as typeof patch;
    const next = { ...reads.screen(boardId, screenId), ...given };
    if (patch.frame && patch.width === undefined) next.width = frameSizes[patch.frame].width;
    sql.updateScreen.run(next.title, next.frame, next.x, next.y, next.width, next.html, next.css, JSON.stringify(next.marks), next.frame, screenId);
    touch(boardId);
    return reads.screen(boardId, screenId);
  };
  const remove = (boardId: string, screenId: string) => {
    reads.screen(boardId, screenId);
    sql.removeScreen.run(screenId, boardId);
    touch(boardId);
  };
  return { add, update, remove };
}

function mediaWrites(sql: Statements, reads: ReturnType<typeof boardReads>, changed: () => void, touch: (id: string) => void) {
  const saveThumbnail = (boardId: string, screenId: string, shot: { revision: number; dataUrl: string; height?: number | undefined }) => {
    reads.screen(boardId, screenId);
    const saved = sql.setThumbnail.run(shot.dataUrl, shot.revision, shot.height ?? null, screenId, shot.revision).changes > 0;
    if (saved) changed();
    return saved;
  };
  const thumbnail = (boardId: string, screenId: string) =>
    sql.thumbnail.get(screenId, boardId) as { thumbnail: string | null; revision: number | null; current: number } | undefined;
  const addAsset = (boardId: string, asset: Omit<DesignAsset, 'id'>) => {
    reads.row(boardId);
    const id = randomUUID();
    sql.insertAsset.run(id, boardId, asset.label, asset.mime, asset.dataUrl, asset.width, asset.height);
    touch(boardId);
    return id;
  };
  const saveMarkup = (boardId: string, screenId: string, dataUrl: string, note: string) => {
    reads.screen(boardId, screenId);
    const id = randomUUID();
    sql.insertMarkup.run(id, boardId, screenId, dataUrl, note, Date.now());
    return id;
  };
  const markup = (boardId: string, screenId: string) => sql.markup.get(boardId, screenId) as { data: string; note: string } | undefined;
  const saveLayout = (boardId: string, positions: { screenId: string; x: number; y: number; width: number }[], sketch: unknown[]) => {
    reads.row(boardId);
    for (const { screenId, x, y, width } of positions) sql.move.run(x, y, width, screenId, boardId);
    sql.setBoard.run(reads.row(boardId).title, reads.row(boardId).style, JSON.stringify(sketch), reads.row(boardId).marks, boardId);
    touch(boardId);
  };
  return { saveThumbnail, thumbnail, addAsset, saveMarkup, markup, saveLayout };
}

export function createDesignStore({ db, changed, trash }: { db: DatabaseSync; changed: () => void; trash?: TrashService }) {
  db.exec(schema);
  migrate(db);
  const sql = statements(db, trash);
  if (trash) {
    registerTrashTable(trash, 'designBoard', db, 'design_boards', { title: 'title', kind: "'Design board'", changed,
      beforePurge: (id) => { for (const purge of sql.purgeChildren) purge.run(id); } });
  }
  const reads = boardReads(sql);
  const boards = boardWrites(db, sql, reads, changed);
  const remove = (id: string, actor: Parameters<TrashService['move']>[2]) => {
    reads.row(id);
    if (!trash) throw new Error('Trash is unavailable.');
    trash.move('designBoard', [id], actor);
    changed();
  };
  return { ...reads, ...boards, remove, screens: screenWrites(sql, reads, boards.touch), media: mediaWrites(sql, reads, changed, boards.touch), listScreens: reads.screens };
}

export type DesignStore = ReturnType<typeof createDesignStore>;
