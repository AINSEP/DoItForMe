import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import {
  blankSlide, defaultDeckStyle, maxDeckSlides, slideContent, type deckCreate, type DeckDraft, type DeckEditRequest, type DeckSlide,
  type DeckStyle, type DeckSummary, type DeckTarget, type SlideDeck, type SlidePatch, type deckStylePatch,
} from '../../contracts/slides.ts';
import { sanitizeSlide, sanitizeStyle } from './static-html.ts';

type Row = DeckTarget & { draft: string; history: string };
type Record = { draft: DeckDraft; history: DeckDraft[]; revision: number };
type DeckEdit = DeckEditRequest;

function newSlide(content: DeckSlide['content']): DeckSlide {
  return { id: randomUUID(), content: sanitizeSlide(content) };
}

function indexOf(slides: DeckSlide[], id: string) {
  const index = slides.findIndex((slide) => slide.id === id);
  if (index < 0) throw new Error('This slide is unavailable.');
  return index;
}

export function patchSlide(previous: DeckSlide['content'], patch: SlidePatch) {
  const base = patch.layout && patch.layout !== previous.layout
    ? blankSlide(patch.layout, previous.title, previous.notes) : previous;
  const parsed = slideContent.safeParse({ ...base, ...patch });
  if (!parsed.success) throw new Error('Use fields supported by the selected slide layout.');
  return sanitizeSlide(parsed.data);
}

function moveSlide(slides: DeckSlide[], index: number, edit: Extract<DeckEdit, { type: 'move_slide' | 'move_to' }>) {
  const next = edit.type === 'move_to' ? edit.position - 1 : index + (edit.direction === 'up' ? -1 : 1);
  if (next >= slides.length && edit.type === 'move_to') throw new Error('Choose a position within the deck.');
  if (next < 0 || next >= slides.length) return;
  const [slide] = slides.splice(index, 1);
  slides.splice(next, 0, slide!);
}

function assertCanAdd(slides: DeckSlide[]) {
  if (slides.length >= maxDeckSlides) throw new Error(`A deck can have up to ${maxDeckSlides} slides.`);
}

function editSlides(slides: DeckSlide[], edit: Extract<DeckEdit, { slideId: string }>) {
  const index = indexOf(slides, edit.slideId);
  const slide = slides[index]!;
  switch (edit.type) {
    case 'update_slide': slides[index] = { ...slide, content: patchSlide(slide.content, edit.patch) }; break;
    case 'remove_slide':
      if (slides.length === 1) throw new Error('A deck needs at least one slide.');
      slides.splice(index, 1);
      break;
    case 'duplicate_slide':
      assertCanAdd(slides);
      slides.splice(index + 1, 0, newSlide(slide.content));
      break;
    default: moveSlide(slides, index, edit);
  }
}

function applyStyle(patch: z.infer<typeof deckStylePatch>, base: DeckStyle = defaultDeckStyle) {
  return sanitizeStyle({ ...base, ...patch, colors: { ...base.colors, ...patch.colors }, fonts: { ...base.fonts, ...patch.fonts } });
}

function addSlide(slides: DeckSlide[], { position, afterSlideId, slide }: Extract<DeckEdit, { type: 'add_slide' }>) {
  assertCanAdd(slides);
  if (afterSlideId && position !== undefined) throw new Error('Use either position or afterSlideId.');
  if (position !== undefined && position > slides.length + 1) throw new Error('Choose a position within the deck or immediately after its last slide.');
  const index = position !== undefined ? position - 1 : afterSlideId ? indexOf(slides, afterSlideId) + 1 : slides.length;
  slides.splice(index, 0, newSlide(slide));
}

function nextDraft(draft: DeckDraft, edit: Exclude<DeckEdit, { type: 'undo' }>): DeckDraft {
  if (edit.type === 'rename') return { ...draft, title: edit.title };
  if (edit.type === 'apply_theme') return { ...draft, theme: edit.theme };
  if (edit.type === 'set_style') return { ...draft, style: applyStyle(edit.style, draft.style) };
  const slides = [...draft.slides];
  if (edit.type === 'add_slide') addSlide(slides, edit);
  else editSlides(slides, edit);
  return { ...draft, slides };
}

function decode(row: Row): Record {
  return { draft: JSON.parse(row.draft) as DeckDraft, history: JSON.parse(row.history) as DeckDraft[], revision: row.revision };
}

function reply(id: string, { draft, history, revision }: Record): SlideDeck {
  return { ...draft, id, revision, canUndo: history.length > 0 };
}

function openDecks({ db, changed }: { db: DatabaseSync; changed: () => void }) {
  db.exec(`CREATE TABLE IF NOT EXISTS office_slide_decks (
    id TEXT PRIMARY KEY, revision INTEGER NOT NULL, draft TEXT NOT NULL, history TEXT NOT NULL
  ) STRICT`);
  const select = db.prepare('SELECT id, revision, draft, history FROM office_slide_decks WHERE id = ?');
  const list = db.prepare(`SELECT id, revision, json_extract(draft, '$.title') AS title,
    json_extract(draft, '$.theme') AS theme, json_array_length(draft, '$.slides') AS slideCount
    FROM office_slide_decks ORDER BY rowid DESC`);
  const insert = db.prepare('INSERT INTO office_slide_decks (id, revision, draft, history) VALUES (?, 1, ?, ?)');
  const update = db.prepare('UPDATE office_slide_decks SET draft = ?, history = ?, revision = revision + 1 WHERE id = ? AND revision = ?');
  const read = ({ id }: { id: string }) => {
    const row = select.get(id) as Row | undefined;
    if (!row) throw new Error('This deck is unavailable.');
    return decode(row);
  };
  const create = ({ title, theme = 'paper', style, slides = [blankSlide(style ? 'html' : 'title', title)] }: z.infer<typeof deckCreate>,
    authorize?: (draft: DeckDraft) => void) => {
    const id = randomUUID();
    const draft: DeckDraft = { title, theme, slides: slides.map(newSlide), ...(style && { style: applyStyle(style) }) };
    authorize?.(draft);
    insert.run(id, JSON.stringify(draft), '[]');
    changed();
    return reply(id, { draft, revision: 1, history: [] });
  };
  const commit = ({ id, revision }: DeckTarget, draft: DeckDraft, history: DeckDraft[]) => {
    if (!update.run(JSON.stringify(draft), JSON.stringify(history), id, revision).changes) throw staleDeck();
    changed();
    return reply(id, { draft, history, revision: revision + 1 });
  };
  return { read, create, commit, list: () => list.all() as DeckSummary[] };
}

function staleDeck() {
  return new Error('This deck changed. Load the latest revision before applying your edit.');
}

export function createDeckStore(ports: Parameters<typeof openDecks>[0]) {
  const { read, commit, create, list } = openDecks(ports);
  const get = ({ id }: { id: string }) => reply(id, read({ id }));
  const edit = (change: DeckEdit, authorize?: (next: DeckDraft, previous: DeckDraft) => void) => {
    const { draft, history, revision } = read(change);
    if (revision !== change.revision) throw staleDeck();
    if (change.type === 'undo') {
      const previous = history.pop();
      if (!previous) throw new Error('There are no deck changes to undo.');
      return commit(change, previous, history);
    }
    const next = nextDraft(draft, change);
    authorize?.(next, draft);
    if (JSON.stringify(next) === JSON.stringify(draft)) return reply(change.id, { draft, history, revision });
    return commit(change, next, [...history, draft].slice(-20));
  };
  return { list, get, create, edit };
}

export type DeckStore = ReturnType<typeof createDeckStore>;
