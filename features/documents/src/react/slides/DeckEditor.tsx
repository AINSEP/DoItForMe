import { openRoute } from '@difm/contracts/route-location';
import type { DocumentsUi } from '../ports.js';
import { useEffect, useRef, useState } from 'react';
import type { WorkbookPickerPorts } from '../ports.js';
import { blankSlide, deckTheme, isHtmlDeck, maxDeckSlides, slideContent, type DecksBridge, type DeckEditRequest, type SlideContent, type SlideDeck } from '@difm/contracts';
import { DeckTitleForm } from './DeckTitleDialog.js';
import type { ExportFormat } from './export.js';
import { useEditorFullscreen } from './fullscreen.js';
import { DeckStylePanel, HtmlDeckTools } from './HtmlDeckTools.js';
import { HtmlSlideFrame } from './HtmlSlide.js';
import { slideError, useDeck } from './live-decks.js';
import { Presenter } from './Presenter.js';
import { slidesHash, type presentationFromHash } from '@difm/contracts';
import { layoutLabels, themes } from './slide-design.js';
import { SlideInspector } from './SlideInspector.js';
import { SlidePreview } from './SlidePreview.js';

export type OfficeBridge = WorkbookPickerPorts & { decks: DecksBridge };
type Mutation = DeckEditRequest;
type Draft = { revision: number; id: string; base: SlideContent; content: SlideContent };
type Write = (request: Mutation) => Promise<SlideDeck>;
type FilmstripEdit = 'add' | 'up' | 'down' | 'remove' | 'duplicate';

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

function useStylePanel() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  return { open, trigger, close, show: () => setOpen(true) };
}

export function DeckToolbar({ ui, useEditorFullscreenHook = useEditorFullscreen, deck, slideId, disabled, bridge, write, present, action, style }: {
  deck: SlideDeck; slideId: string; disabled: boolean; bridge: DecksBridge; write: Write; present: () => void; action: ReturnType<typeof useDeckAction>;
  style: ReturnType<typeof useStylePanel>;
} & { ui: DocumentsUi; useEditorFullscreenHook?: typeof useEditorFullscreen }) {
  const { useT, IconButton, Glyph } = ui;
  const t = useT();
  // The revision the typed title started from. A second press while the form is open keeps it.
  const [renaming, setRenaming] = useState<number>();
  const renameButton = useRef<HTMLButtonElement>(null);
  const closeRename = () => { setRenaming(undefined); renameButton.current?.focus(); };
  const { fullscreen, toggle } = useEditorFullscreenHook();
  const target = { id: deck.id, revision: deck.revision };
  const exportAs = (format: ExportFormat) => action.run(async () => {
    const { downloadDeck } = await import('./export.js');
    await downloadDeck(ui, deck, format, format === 'png' ? slideId : undefined);
  });
  return <header className="difm-slide-toolbar" data-fullscreen={fullscreen ? 'true' : undefined}>
    <div className="difm-slide-toolbar-title">
      {disabled ? <IconButton label={t('All decks')} icon="arrow-left-line" disabled />
        : <a className="difm-icon-button" href={slidesHash()} title={t('All decks')} aria-label={t('All decks')}><Glyph name="arrow-left-line" size={16} /></a>}
      {renaming === undefined ? <h1>{deck.title}</h1> : <DeckTitleForm ui={ui} title={deck.title} onClose={closeRename}
        onSave={async (title) => { await write({ type: 'rename', id: deck.id, revision: renaming, title }); }} />}
      <IconButton ref={renameButton} label={t('Rename')} icon="edit-line" disabled={disabled} aria-expanded={renaming !== undefined}
        onClick={() => setRenaming((opened) => opened ?? deck.revision)} />
    </div>
    <div className="difm-slide-actions">
      {isHtmlDeck(deck) ? <>
        <IconButton ref={style.trigger} label={t('Style guide')} icon="palette-line" aria-expanded={style.open} disabled={disabled}
          onClick={style.show} />
        <HtmlDeckTools ui={ui} deck={deck} bridge={bridge} disabled={disabled} slideId={slideId} />
      </> : <label className="difm-slide-theme">{t('Theme')}<select value={deck.theme} disabled={disabled} onChange={(event) => {
        const theme = deckTheme.parse(event.currentTarget.value);
        void action.run(() => write({ type: 'apply_theme', ...target, theme }));
      }}>{deckTheme.options.map((theme) => <option key={theme} value={theme}>{t(themes[theme].label)}</option>)}</select></label>}
      <IconButton label={t('Undo')} icon="arrow-go-back-line" disabled={disabled || !deck.canUndo}
        onClick={() => void action.run(() => write({ type: 'undo', ...target }))} />
      <IconButton label={fullscreen ? t('Exit full screen') : t('Full screen')} icon={fullscreen ? 'fullscreen-exit-line' : 'fullscreen-line'} onClick={toggle} />
      <IconButton label={t('Export PPTX')} icon="file-ppt-2-line" disabled={disabled} onClick={() => void exportAs('pptx')} />
      <IconButton label={t('Export PDF')} icon="file-pdf-2-line" disabled={disabled} onClick={() => void exportAs('pdf')} />
      <IconButton label={t('Export slide PNG')} icon="image-line" disabled={disabled} onClick={() => void exportAs('png')} />
      <IconButton label={t('Present')} icon="play-line" disabled={disabled} onClick={present} />
    </div>
  </header>;
}

function Filmstrip({ ui, deck, bridge, index, disabled, select, edit }: {
  deck: SlideDeck; bridge: DecksBridge; index: number; disabled: boolean; select: (id: string) => void;
  edit: (operation: FilmstripEdit) => void;
} & { ui: DocumentsUi }) {
  const { useT, pageEntity, IconButton } = ui;
  const t = useT();
  const theme = themes[deck.theme];
  const designed = isHtmlDeck(deck);
  return <nav className="difm-slide-filmstrip" aria-label={t('Deck slides')}>
    <button type="button" className="difm-button is-tonal" onClick={() => edit('add')} disabled={disabled || deck.slides.length >= maxDeckSlides}>{t('Add slide')}</button>
    <ol>
      {deck.slides.map(({ id, content }, position) => <li key={id} {...pageEntity({ kind: 'slide', id, parentId: deck.id, page: position + 1, revision: deck.revision, title: content.title })}>
        <button type="button" disabled={disabled && position !== index} aria-current={position === index ? 'step' : undefined}
          aria-label={t('Slide {position} · {title}', { position: position + 1, title: content.title || t('Untitled slide') })}
          onClick={() => select(id)} className="difm-slide-thumbnail">
          <span className="difm-slide-thumbnail-number">{position + 1}</span>
          {designed ? <HtmlSlideFrame ui={ui} bridge={bridge} deck={deck} index={position} miniature />
            : <span className="difm-slide-thumbnail-cover" style={{ background: theme.background, color: theme.ink, borderBlockStartColor: theme.accent }}>
            <small>{t(layoutLabels[content.layout])}</small>
            <strong>{content.title || t('Untitled slide')}</strong>
          </span>}
        </button>
      </li>)}
    </ol>
    <div className="difm-slide-actions">
      <IconButton label={t('Move up')} icon="arrow-up-line" disabled={disabled || index <= 0} onClick={() => edit('up')} />
      <IconButton label={t('Move down')} icon="arrow-down-line" disabled={disabled || index >= deck.slides.length - 1} onClick={() => edit('down')} />
      <IconButton label={t('Duplicate slide')} icon="file-copy-line" disabled={disabled || deck.slides.length >= maxDeckSlides} onClick={() => edit('duplicate')} />
      <IconButton label={t('Remove slide')} icon="delete-bin-line" disabled={disabled || deck.slides.length === 1} onClick={() => edit('remove')} />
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

function DraftActions({ ui, state, action, save }: {
  state: ReturnType<typeof useSlideDraft>; action: ReturnType<typeof useDeckAction>; save: () => void;
} & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  if (!state.draft) return <p role="status" className="difm-slide-hint">{t('Saved')}</p>;
  const { isStale, discard } = state;
  return <>
    {/* Export reads the saved revision. Keep the reason visible even when disabled buttons cannot receive focus. */}
    {!isStale && !action.pending && <p role="status" className="difm-slide-hint">{t('Export is unavailable while you have unsaved edits. Choose Save slide to export your changes.')}</p>}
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
  const editSlides = (operation: FilmstripEdit) => action.run(async () => {
    const slideId = state.slide.id;
    if (operation === 'add') {
      const updated = await write({ type: 'add_slide', ...target, slide: blankSlide(isHtmlDeck(deck) ? 'html' : 'bullets'), afterSlideId: slideId });
      state.select(updated.slides[state.index + 1]!.id);
    } else if (operation === 'duplicate') {
      const updated = await write({ type: 'duplicate_slide', ...target, slideId });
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
  const leave = useRef(save);
  leave.current = save;
  // Switching file tabs unmounts the editor, so an edited slide is saved first. Undo still reverses it.
  useEffect(() => () => { void leave.current(); }, []);
  return { state, action, editSlides, save };
}

type Presentation = ReturnType<typeof presentationFromHash>;

function isSlideImage(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/iu.test(file.name);
}

function useSlideDrop({ ui, state, action, deck, library, write }: {
  ui: DocumentsUi; state: ReturnType<typeof useSlideDraft>; action: ReturnType<typeof useDeckAction>;
  deck: SlideDeck; library: OfficeBridge['library']; write: Write;
}) {
  const { useFileDrop, dropLibraryFiles } = ui;
  return useFileDrop((files) => void action.run(async () => {
    if (state.draft) throw new Error('Save or review your changes before dropping files here.');
    const image = files.find(isSlideImage);
    if (!image) throw new Error('Drop an image to add a slide');
    if (deck.slides.length >= maxDeckSlides) throw new Error('This deck already has the maximum number of slides.');
    const imported = await dropLibraryFiles(library!, [image]);
    const id = imported.ids?.[0];
    if (!id) throw new Error(imported.failed[0]?.message ?? 'Could not import this file.');
    const updated = await write({ type: 'add_slide', id: deck.id, revision: deck.revision, afterSlideId: state.slide.id,
      slide: { layout: 'image', title: image.name.slice(0, 120), notes: '', image: { reference: `LIB:${id}`, alt: image.name.slice(0, 200) } } });
    state.select(updated.slides[state.index + 1]!.id);
  }), !library || action.pending);
}

function visibleSlideContent({ draft, slide }: ReturnType<typeof useSlideDraft>) {
  return draft?.content ?? slide.content;
}

function DeckProperties({ ui, style, deck, write, bridge, content, controls }: {
  ui: DocumentsUi; style: ReturnType<typeof useStylePanel>; deck: SlideDeck; write: Write;
  bridge: OfficeBridge; content: SlideContent; controls: ReturnType<typeof useEditControls>;
}) {
  const { state, action, save } = controls;
  return <div className="difm-slide-properties">
    {style.open ? <DeckStylePanel ui={ui} deck={deck} onClose={style.close} write={write} /> : <>
      <SlideInspector key={state.slide.id} ui={ui} content={content} bridge={bridge} update={state.edit} disabled={action.pending} />
      <DraftActions ui={ui} state={state} action={action} save={() => void save()} />
    </>}
  </div>;
}

function DeckWorkspace({ ui, useSlideDropHook = useSlideDrop, useEditControlsHook = useEditControls, useStylePanelHook = useStylePanel, deck, bridge, write, presentation }: { deck: SlideDeck; bridge: OfficeBridge; write: Write; presentation: Presentation } & { ui: DocumentsUi; useEditControlsHook?: typeof useEditControls; useSlideDropHook?: typeof useSlideDrop; useStylePanelHook?: typeof useStylePanel }) {
  const { useT, invoke, FileDropHint, pageEntity } = ui;
  const t = useT();
  const controls = useEditControlsHook(deck, write);
  const { state, action, editSlides } = controls;
  const style = useStylePanelHook();
  const present = (slideId: string, mode: 'presenter' | 'audience') => action.run(async () => {
    const { route } = await invoke('deck.present', { id: deck.id, revision: deck.revision, slideId, mode });
    openRoute(route);
  });
  const content = visibleSlideContent(state);
  const disabled = action.pending || Boolean(state.draft);
  const library = bridge.library;
  const drop = useSlideDropHook({ ui, state, action, deck, library, write });
  return <section className="difm-slides-editor" {...drop.handlers}>
    <DeckToolbar ui={ui} deck={deck} slideId={state.slide.id} disabled={disabled} bridge={bridge.decks} action={action} write={write} style={style}
      present={() => void present(state.slide.id, 'presenter')} />
    {library && drop.over && <FileDropHint label={t('Drop an image to add a slide')} over busy={action.pending} />}
    {action.error && <p className="difm-slide-error" role="alert">{t(action.error)}</p>}
    {action.pending && <p className="difm-slide-error" role="status">{t('Working…')}</p>}
    <div className="difm-slide-workspace" data-style-open={style.open}>
      <Filmstrip ui={ui} deck={deck} bridge={bridge.decks} index={state.index} select={state.select} edit={(operation) => void editSlides(operation)} disabled={disabled} />
      <div className="difm-slide-stage" {...pageEntity({ kind: 'slide', id: state.slide.id,
        parentId: deck.id, page: state.index + 1, revision: deck.revision, title: state.slide.content.title,
      }, !presentation)} role="region" aria-label={t('Slide canvas')}>
        <SlidePreview ui={ui} bridge={bridge.decks} content={content} theme={deck.theme} deck={deck} index={state.index} />
        <p className="difm-slide-stage-caption">{t('Slide')} {state.index + 1} {t('of')} {deck.slides.length}</p>
      </div>
      <DeckProperties ui={ui} style={style} deck={deck} write={write} bridge={bridge} content={content} controls={controls} />
    </div>
    {presentation && <Presenter ui={ui} deck={deck} bridge={bridge.decks}
      startIndex={Math.max(0, deck.slides.findIndex(({ id }) => id === presentation.slideId))}
      audience={presentation.mode === 'audience'} onMode={(slideId, mode) => void present(slideId, mode)}
      onClose={() => { openRoute(slidesHash(deck.slug ?? deck.id)); }} />}
  </section>;
}

export function DeckEditor({ ui, useDeckHook = useDeck, id, bridge, presentation }: { id: string; bridge: OfficeBridge; presentation: Presentation } & { ui: DocumentsUi; useDeckHook?: typeof useDeck }) {
  const { useT } = ui;
  const t = useT();
  const { deck, error, setWritten } = useDeckHook(ui, bridge.decks, id, 'open');
  const write: Write = async (request) => {
    const updated = await ui.editDeck(request);
    setWritten(updated);
    return updated;
  };
  return <>
    {error && <p role="alert">{error} <a href={slidesHash()}>{t('All decks')}</a></p>}
    {deck ? <DeckWorkspace ui={ui} deck={deck} bridge={bridge} write={write} presentation={presentation} />
      : !error && <p role="status">{t('Opening deck…')}</p>}
  </>;
}
