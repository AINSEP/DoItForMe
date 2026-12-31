import { createDeckStore as createOfficeStore, type DeckDeleteRequest } from '@jini-ai/office/slides';
import type { TrashActor } from '@difm/contracts';
import { CommandRefusal } from '@difm/commands';
import type { z } from 'zod';
import {
  blankSlide, defaultDeckStyle, maxDeckSlides, slideContent, type deckCreate, type DeckDraft, type DeckEditRequest, type DeckSlide,
  type DeckStyle, type DeckSummary, type DeckTarget, type SlideDeck, type SlidePatch, type deckStylePatch,
} from '@difm/contracts';


export type DeckRecord = { id?: string; slug?: string; draft: DeckDraft; history: DeckDraft[]; revision: number };
type DeckEdit = DeckEditRequest;

function reply(id: string, { id: canonicalId, slug, draft, history, revision }: DeckRecord): SlideDeck {
  return { ...draft, id: canonicalId ?? id, ...(slug && { slug }), revision, canUndo: history.length > 0 };
}

export interface DeckPersistence {
  read(input: { id: string }): DeckRecord | undefined;
  list(): DeckSummary[];
  insert(id: string, draft: DeckDraft): void;
  update(target: DeckTarget, draft: DeckDraft, history: DeckDraft[]): boolean;
}
export type DeckSanitizer = { sanitizeSlide(content: DeckSlide['content']): DeckSlide['content']; sanitizeStyle(style: DeckStyle): DeckStyle };

function staleDeck() {
  return new Error('This deck changed. Load the latest revision before applying your edit.');
}

function newSlide(newId: () => string, sanitizeSlide: DeckSanitizer['sanitizeSlide'], content: DeckSlide['content']): DeckSlide {
  return { id: newId(), content: sanitizeSlide(content) };
}

function indexOf(slides: DeckSlide[], id: string) {
  const index = slides.findIndex((slide) => slide.id === id);
  if (index < 0) throw new CommandRefusal('INPUT', 'This slide is unavailable.');
  return index;
}

function patchSlide(sanitizeSlide: DeckSanitizer['sanitizeSlide'], previous: DeckSlide['content'], patch: SlidePatch) {
  const base = patch.layout && patch.layout !== previous.layout
    ? blankSlide(patch.layout, previous.title, previous.notes) : previous;
  const parsed = slideContent.safeParse({ ...base, ...patch });
  if (!parsed.success) throw new CommandRefusal('INPUT', 'Use fields supported by the selected slide layout.');
  return sanitizeSlide(parsed.data);
}

function moveSlide(slides: DeckSlide[], index: number, edit: Extract<DeckEdit, { type: 'move_slide' | 'move_to' }>) {
  const next = edit.type === 'move_to' ? edit.position - 1 : index + (edit.direction === 'up' ? -1 : 1);
  if (next >= slides.length && edit.type === 'move_to') throw new CommandRefusal('INPUT', 'Choose a position within the deck.');
  if (next < 0 || next >= slides.length) return;
  const [slide] = slides.splice(index, 1);
  slides.splice(next, 0, slide!);
}

function assertCanAdd(slides: DeckSlide[]) {
  if (slides.length >= maxDeckSlides) throw new CommandRefusal('INPUT', `A deck can have up to ${maxDeckSlides} slides.`);
}

function editSlides(newId: () => string, sanitizeSlide: DeckSanitizer['sanitizeSlide'], slides: DeckSlide[], edit: Extract<DeckEdit, { slideId: string }>) {
  const index = indexOf(slides, edit.slideId);
  const slide = slides[index]!;
  switch (edit.type) {
    case 'update_slide': slides[index] = { ...slide, content: patchSlide(sanitizeSlide, slide.content, edit.patch) }; break;
    case 'remove_slide':
      if (slides.length === 1) throw new CommandRefusal('INPUT', 'A deck needs at least one slide.');
      slides.splice(index, 1);
      break;
    case 'duplicate_slide':
      assertCanAdd(slides);
      slides.splice(index + 1, 0, newSlide(newId, sanitizeSlide, slide.content));
      break;
    default: moveSlide(slides, index, edit);
  }
}

function applyStyle(sanitizeStyle: DeckSanitizer['sanitizeStyle'], patch: z.infer<typeof deckStylePatch>, base: DeckStyle = defaultDeckStyle) {
  return sanitizeStyle({ ...base, ...patch, colors: { ...base.colors, ...patch.colors }, fonts: { ...base.fonts, ...patch.fonts } });
}

function addSlide(newId: () => string, sanitizeSlide: DeckSanitizer['sanitizeSlide'], slides: DeckSlide[], { position, afterSlideId, slide }: Extract<DeckEdit, { type: 'add_slide' }>) {
  assertCanAdd(slides);
  if (afterSlideId && position !== undefined) throw new CommandRefusal('INPUT', 'Use either position or afterSlideId.');
  if (position !== undefined && position > slides.length + 1) throw new CommandRefusal('INPUT', 'Choose a position within the deck or immediately after its last slide.');
  const index = position !== undefined ? position - 1 : afterSlideId ? indexOf(slides, afterSlideId) + 1 : slides.length;
  slides.splice(index, 0, newSlide(newId, sanitizeSlide, slide));
}

function nextDraft(newId: () => string, { sanitizeSlide, sanitizeStyle }: DeckSanitizer, draft: DeckDraft, edit: Exclude<DeckEdit, { type: 'undo' }>): DeckDraft {
  if (edit.type === 'rename') return { ...draft, title: edit.title };
  if (edit.type === 'apply_theme') return { ...draft, theme: edit.theme };
  if (edit.type === 'set_style') return { ...draft, style: applyStyle(sanitizeStyle, edit.style, draft.style) };
  const slides = [...draft.slides];
  if (edit.type === 'add_slide') addSlide(newId, sanitizeSlide, slides, edit);
  else editSlides(newId, sanitizeSlide, slides, edit);
  return { ...draft, slides };
}


function deckDraftOperations(newId: () => string, { sanitizeSlide, sanitizeStyle }: DeckSanitizer) {
  return {
    newSlide: (content: DeckSlide['content']) => newSlide(newId, sanitizeSlide, content),
    applyStyle: (style: z.infer<typeof deckStylePatch>) => applyStyle(sanitizeStyle, style),
    nextDraft: (draft: DeckDraft, edit: Exclude<DeckEdit, { type: 'undo' }>) => nextDraft(newId, { sanitizeSlide, sanitizeStyle }, draft, edit),
  };
}

export type DeckTrash = (id: string, actor: TrashActor, verify: () => void) => void;

type StorePorts = {
  trash?: DeckTrash;
  storage: DeckPersistence; changed: () => void; newId: () => string; sanitizer: DeckSanitizer;
};

function bindDeckDelete({ storage, newId, sanitizer, trash }: Omit<StorePorts, 'changed'>) {
  return function deleteDeck(target: Pick<DeckDeleteRequest, 'deckId' | 'expectedRevision'>, actor: TrashActor) {
    if (!trash) throw new CommandRefusal('UNAVAILABLE', 'Deck Trash is unavailable.');
    // Bind the actor per call. Trash owns the transaction and publishes the change on move and restore.
    const office = createOfficeStore({ storage, newId, sanitizer, changed: () => {}, trash: ({ deckId, expectedRevision }) => {
      trash(deckId, actor, () => {
        if (storage.read({ id: deckId })?.revision !== expectedRevision) throw staleDeck();
      });
      return true;
    } });
    office.deleteDeck({ ...target, workspaceId: office.workspaceId });
  };
}

export function createDeckStore({ storage, changed, newId, sanitizer, trash }: StorePorts) {
  const { newSlide, applyStyle, nextDraft } = deckDraftOperations(newId, sanitizer);
  const read = (target: { id: string }) => {
    const record = storage.read(target);
    if (!record) throw new CommandRefusal('INPUT', 'This deck is unavailable.');
    return record;
  };
  const create = ({ title, theme = 'paper', style, slides = [blankSlide(style ? 'html' : 'title', title)] }: z.infer<typeof deckCreate>,
    authorize?: (draft: DeckDraft) => void) => {
    const id = newId();
    const draft: DeckDraft = { title, theme, slides: slides.map(newSlide), ...(style && { style: applyStyle(style) }) };
    authorize?.(draft);
    storage.insert(id, draft);
    changed();
    return reply(id, read({ id }));
  };
  const commit = ({ id, revision }: DeckTarget, draft: DeckDraft, history: DeckDraft[]) => {
    if (!storage.update({ id, revision }, draft, history)) throw staleDeck();
    changed();
    return reply(id, read({ id }));
  };
  const get = ({ id }: { id: string }) => reply(id, read({ id }));
  const edit = (change: DeckEdit, authorize?: (next: DeckDraft, previous: DeckDraft) => void) => {
    const record = read(change);
    const { draft, history, revision } = record;
    if (revision !== change.revision) throw staleDeck();
    if (change.type === 'undo') {
      const previous = history.pop();
      if (!previous) throw new CommandRefusal('INPUT', 'There are no deck changes to undo.');
      return commit(change, previous, history);
    }
    const next = nextDraft(draft, change);
    authorize?.(next, draft);
    if (JSON.stringify(next) === JSON.stringify(draft)) return reply(change.id, record);
    return commit(change, next, [...history, draft].slice(-20));
  };
  const deleteDeck = bindDeckDelete({ storage, newId, sanitizer, trash });
  return { list: storage.list, get, create, edit, deleteDeck };
}

export type DeckStore = ReturnType<typeof createDeckStore>;
