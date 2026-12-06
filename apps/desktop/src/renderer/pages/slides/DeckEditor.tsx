import { useT } from '@jini-ai/ui';
import { useRef, useState } from 'react';
import type { DifmBridge } from '../../../contracts/bridge.ts';
import { blankSlide, deckTheme, maxDeckSlides, slideContent, type DecksBridge, type DeckEditRequest, type SlideContent, type SlideDeck } from '../../../contracts/slides.ts';
import { DeckTitleDialog } from './DeckTitleDialog.tsx';
import { HtmlSlideFrame, isHtmlDeck } from './HtmlSlide.tsx';
import { HtmlDeckTools } from './HtmlDeckTools.tsx';
import { RevealPresenter } from './RevealPresenter.tsx';
import type { ExportFormat } from './export.ts';
import { useEditorFullscreen } from './fullscreen.ts';
import { slideError, useDeck } from './live-decks.ts';
import { Presenter } from './Presenter.tsx';
import { slidesHash } from './routes.ts';
import { layoutLabels, themes } from './slide-design.ts';
import { SlideInspector } from './SlideInspector.tsx';
import { SlidePreview } from './SlidePreview.tsx';

export type OfficeBridge = Pick<DifmBridge, 'library' | 'sheets'> & { decks: DecksBridge };
type Mutation = DeckEditRequest;
type Draft = { revision: number; id: string; base: SlideContent; content: SlideContent };
type Write = (request: Mutation) => Promise<SlideDeck>;
type SlideOperation = 'add' | 'up' | 'down' | 'remove' | 'duplicate';

function useDeckAction() {
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError('');
    try { await work(); }
    catch (problem) { setError(slideError(problem, 'Could not complete this deck action.')); }
    finally { lock.current = false; setPending(false); }
  };
  return { pending, error, run, clear: () => setError('') };
}

function DeckToolbar({ deck, disabled, bridge, write, present, action, slideId }: {
  deck: SlideDeck; disabled: boolean; bridge: DecksBridge; write: Write; present: () => void; action: ReturnType<typeof useDeckAction>; slideId?: string;
}) {
  const t = useT();
  const [renaming, setRenaming] = useState<number>();
  const { fullscreen, toggle } = useEditorFullscreen();
  const target = { id: deck.id, revision: deck.revision };
  const exportAs = (format: ExportFormat) => action.run(async () => {
    const { downloadDeck, downloadRendered } = await import('./export.ts');
    await (isHtmlDeck(deck) ? downloadRendered(bridge, deck, format) : downloadDeck(bridge, deck, format));
  });
  return <header className="difm-slide-toolbar" data-fullscreen={fullscreen ? 'true' : undefined}>
    <div className="difm-slide-toolbar-title">
      {disabled ? <span>{t('All decks')}</span> : <a href={slidesHash()}>{t('All decks')}</a>}
      <h1>{deck.title}</h1>
      <button type="button" className="difm-button" disabled={disabled} onClick={() => setRenaming(deck.revision)}>{t('Rename')}</button>
    </div>
    <div className="difm-slide-actions">
      {!isHtmlDeck(deck) && <label className="difm-slide-theme">{t('Theme')}<select value={deck.theme} disabled={disabled} onChange={(event) => {
        const theme = deckTheme.parse(event.currentTarget.value);
        void action.run(() => write({ type: 'apply_theme', ...target, theme }));
      }}>{deckTheme.options.map((theme) => <option key={theme} value={theme}>{t(themes[theme].label)}</option>)}</select></label>}
      {isHtmlDeck(deck) && <HtmlDeckTools deck={deck} bridge={bridge} write={write} disabled={disabled} slideId={slideId} />}
      <button type="button" className="difm-button" disabled={disabled || !deck.canUndo} onClick={() =>
        void action.run(() => write({ type: 'undo', ...target }))}>{t('Undo')}</button>
      <button type="button" className="difm-button" onClick={toggle}>{fullscreen ? t('Exit full screen') : t('Full screen')}</button>
      <button type="button" className="difm-button" disabled={disabled} onClick={() => void exportAs('pptx')}>{t('Export PPTX')}</button>
      <button type="button" className="difm-button" disabled={disabled} onClick={() => void exportAs('pdf')}>{t('Export PDF')}</button>
      <button type="button" className="difm-button is-primary" disabled={disabled || !deck.slides.length} onClick={present}>{t('Present')}</button>
    </div>
    {renaming !== undefined && <DeckTitleDialog title={deck.title} onClose={() => setRenaming(undefined)}
      onSave={async (title) => { await write({ type: 'rename', id: deck.id, revision: renaming, title }); }} />}
  </header>;
}

function Filmstrip({ deck, index, disabled, select, edit }: {
  deck: SlideDeck; index: number; disabled: boolean; select: (id: string) => void;
  edit: (operation: SlideOperation) => void;
}) {
  const t = useT();
  const theme = themes[deck.theme];
  return <nav className="difm-slide-filmstrip" aria-label={t('Deck slides')}>
    <button type="button" className="difm-button is-tonal" onClick={() => edit('add')} disabled={disabled || deck.slides.length >= maxDeckSlides}>{t('Add slide')}</button>
    <ol>
      {deck.slides.map(({ id, content }, position) => <li key={id}>
        <button type="button" disabled={disabled && position !== index} aria-current={position === index ? 'step' : undefined}
          onClick={() => select(id)} className="difm-slide-thumbnail" aria-label={`${position + 1}. ${content.title || t('Untitled slide')}`}>
          <span className="difm-slide-thumbnail-number">{position + 1}</span>
          {content.layout === 'html'
            ? <span className="difm-slide-thumbnail-html"><HtmlSlideFrame deck={deck} content={content} index={position} label={content.title} /></span>
            : <span className="difm-slide-thumbnail-cover" style={{ background: theme.background, color: theme.ink, borderBlockStartColor: theme.accent }}>
              <small>{t(layoutLabels[content.layout])}</small>
              <strong>{content.title || t('Untitled slide')}</strong>
            </span>}
        </button>
      </li>)}
    </ol>
    <div className="difm-slide-actions">
      <button type="button" className="difm-button" disabled={disabled || index <= 0} onClick={() => edit('up')}>{t('Move up')}</button>
      <button type="button" className="difm-button" disabled={disabled || index >= deck.slides.length - 1} onClick={() => edit('down')}>{t('Move down')}</button>
      <button type="button" className="difm-button" disabled={disabled || !deck.slides.length || deck.slides.length >= maxDeckSlides} onClick={() => edit('duplicate')}>{t('Duplicate slide')}</button>
      <button type="button" className="difm-button" disabled={disabled || deck.slides.length <= 1} onClick={() => edit('remove')}>{t('Remove slide')}</button>
    </div>
  </nav>;
}

function rebaseSlide(draft: Draft | undefined, deck: SlideDeck) {
  if (!draft || draft.revision === deck.revision) return draft;
  const base = deck.slides.find(({ id }) => id === draft.id)?.content;
  if (!base || JSON.stringify(base) !== JSON.stringify(draft.base)) return draft;
  return { ...draft, base, revision: deck.revision };
}

function useSlideDraft(deck: SlideDeck) {
  const [selected, select] = useState<string>();
  const [local, setDraft] = useState<Draft>();
  const draft = rebaseSlide(local, deck);
  const index = Math.max(0, deck.slides.findIndex(({ id }) => id === (draft?.id ?? selected)));
  const slide = deck.slides[index]!;
  const isStale = draft !== undefined && draft.revision !== deck.revision;
  const edit = (content: SlideContent) => {
    if (!isStale && JSON.stringify(slide.content) === JSON.stringify(content)) setDraft(undefined);
    else setDraft({ revision: draft?.revision ?? deck.revision, id: draft?.id ?? slide.id, base: draft?.base ?? slide.content, content });
  };
  return { slide, index, select, draft, isStale, edit, discard: () => setDraft(undefined) };
}

function DraftActions({ state, action, save }: {
  state: ReturnType<typeof useSlideDraft>; action: ReturnType<typeof useDeckAction>; save: () => void;
}) {
  const t = useT();
  if (!state.draft) return <p role="status" className="difm-slide-hint">{t('Saved')}</p>;
  const { isStale, discard } = state;
  return <>
    {isStale && <p role="status" className="difm-slide-conflict">{t('The saved deck changed. Your draft is still visible. Copy any edits you want to keep before loading the latest slide.')}</p>}
    <div className="difm-slide-actions">
      <button type="button" className="difm-button is-primary" onClick={save} disabled={action.pending || isStale}>{t('Save slide')}</button>
      <button type="button" className="difm-button" disabled={action.pending} onClick={() => { discard(); action.clear(); }}>
        {isStale ? t('Load latest slide') : t('Discard edits')}
      </button>
    </div>
  </>;
}

function useEditControls(deck: SlideDeck, write: Write) {
  const state = useSlideDraft(deck);
  const action = useDeckAction();
  const target = { id: deck.id, revision: deck.revision };
  const editSlides = (operation: SlideOperation) => action.run(async () => {
    const slideId = state.slide.id;
    if (operation === 'add' || operation === 'duplicate') {
      const updated = await write(operation === 'duplicate' ? { type: 'duplicate_slide', ...target, slideId }
        : { type: 'add_slide', ...target, slide: blankSlide(isHtmlDeck(deck) ? 'html' : 'bullets'), afterSlideId: slideId });
      state.select(updated.slides[state.index + 1]!.id);
    } else if (operation === 'remove') {
      const updated = await write({ type: 'remove_slide', ...target, slideId });
      state.select(updated.slides[Math.min(state.index, updated.slides.length - 1)]!.id);
    } else await write({ type: 'move_slide', ...target, slideId, direction: operation });
  });
  const save = () => action.run(async () => {
    if (!state.draft || state.isStale) return;
    const parsed = slideContent.safeParse(state.draft.content);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(`${issue?.path.join('.') ?? 'Slide'} · ${issue?.message ?? 'Check the slide fields.'}`);
    }
    await write({ type: 'update_slide', id: deck.id, revision: state.draft.revision, slideId: state.draft.id, patch: parsed.data });
    state.discard();
  });
  return { state, action, editSlides, save };
}

function DeckWorkspace({ deck, bridge, write }: { deck: SlideDeck; bridge: OfficeBridge; write: Write }) {
  const t = useT();
  const { state, action, editSlides, save } = useEditControls(deck, write);
  const [presenting, present] = useState(false);
  const content = state.draft?.content ?? state.slide.content;
  const disabled = action.pending || Boolean(state.draft);
  return <section className="difm-slides-editor">
    <DeckToolbar deck={deck} disabled={disabled} bridge={bridge.decks} action={action} write={write} present={() => present(true)} slideId={state.slide.id} />
    {action.error && <p className="difm-slide-error" role="alert">{t(action.error)}</p>}
    {action.pending && <p className="difm-slide-error" role="status">{t('Working…')}</p>}
    <div className="difm-slide-workspace">
      <Filmstrip deck={deck} index={state.index} select={state.select} edit={(operation) => void editSlides(operation)} disabled={disabled} />
      <div className="difm-slide-stage" role="region" aria-label={t('Slide canvas')}>
        <SlidePreview bridge={bridge.decks} content={content} theme={deck.theme} deck={deck} index={state.index} />
        <p className="difm-slide-stage-caption">{t('Slide')} {state.index + 1} {t('of')} {deck.slides.length}</p>
      </div>
      <div className="difm-slide-properties">
        <SlideInspector content={content} bridge={bridge} update={state.edit} disabled={action.pending} />
        <DraftActions state={state} action={action} save={() => void save()} />
      </div>
    </div>
    {presenting && (isHtmlDeck(deck)
      ? <RevealPresenter deck={deck} bridge={bridge.decks} startIndex={state.index} onClose={() => present(false)} />
      : <Presenter deck={deck} bridge={bridge.decks} startIndex={state.index} onClose={() => present(false)} />)}
  </section>;
}

function EmptyDeck({ title }: { title: string }) {
  const t = useT();
  return <section className="difm-slides-editor difm-slide-empty">
    <a href={slidesHash()}>{t('All decks')}</a>
    <h1>{title}</h1>
    <p role="status">{t('The assistant is building this deck. Slides appear here as they are added.')}</p>
  </section>;
}

export function DeckEditor({ id, bridge }: { id: string; bridge: OfficeBridge }) {
  const t = useT();
  const { deck, error, setWritten } = useDeck(bridge.decks, id);
  const write: Write = async (request) => {
    const updated = await bridge.decks.request(request);
    setWritten(updated);
    return updated;
  };
  return <>
    {error && <p role="alert">{error} <a href={slidesHash()}>{t('All decks')}</a></p>}
    {deck && (deck.slides.length ? <DeckWorkspace deck={deck} bridge={bridge} write={write} /> : <EmptyDeck title={deck.title} />)}
    {!deck && !error && <p role="status">{t('Opening deck…')}</p>}
  </>;
}
