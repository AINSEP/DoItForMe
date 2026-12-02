import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { z } from 'zod';
import {
  blankSlide, maxDeckSlides, slideContent, type deckCreate, type DeckDraft, type DeckRequest, type DeckSlide,
  type DeckSummary, type DeckTarget, type SlideDeck, type SlidePatch,
} from '../../contracts/slides.ts';

type Row = DeckTarget & { draft: string; history: string };
type Record = { draft: DeckDraft; history: DeckDraft[]; revision: number };
export type DeckEdit = Extract<DeckRequest, DeckTarget>;

function newSlide(content: DeckSlide['content']): DeckSlide {
  return { id: randomUUID(), content };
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
  return parsed.data;
}

function editSlides(slides: DeckSlide[], edit: Extract<DeckEdit, { slideId: string }>) {
  const index = indexOf(slides, edit.slideId);
  const slide = slides[index]!;
  if (edit.type === 'update_slide') slides[index] = { ...slide, content: patchSlide(slide.content, edit.patch) };
  if (edit.type === 'remove_slide') {
    if (slides.length === 1) throw new Error('A deck needs at least one slide.');
    slides.splice(index, 1);
  }
  if (edit.type === 'move_slide') {
    const next = index + (edit.direction === 'up' ? -1 : 1);
    if (next >= 0 && next < slides.length) {
      slides.splice(index, 1);
      slides.splice(next, 0, slide);
    }
  }
}

function nextDraft(draft: DeckDraft, edit: Exclude<DeckEdit, { type: 'undo' }>): DeckDraft {
  if (edit.type === 'rename') return { ...draft, title: edit.title };
  if (edit.type === 'apply_theme') return { ...draft, theme: edit.theme };
  const slides = [...draft.slides];
  if (edit.type === 'add_slide') {
    if (slides.length >= maxDeckSlides) throw new Error(`A deck can have up to ${maxDeckSlides} slides.`);
    slides.splice(edit.afterSlideId ? indexOf(slides, edit.afterSlideId) + 1 : slides.length, 0, newSlide(edit.slide));
  } else editSlides(slides, edit);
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
  const create = ({ title, theme = 'paper', slides = [blankSlide('title', title)] }: z.infer<typeof deckCreate>) => {
    const id = randomUUID();
    const draft = { title, theme, slides: slides.map(newSlide) };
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
