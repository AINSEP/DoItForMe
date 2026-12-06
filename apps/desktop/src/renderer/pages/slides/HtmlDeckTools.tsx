import { useT } from '@jini-ai/ui';
import { AnnotationCanvas, type AnnotationCanvasPort, type AnnotationSubmitDetail } from '@jini-ai/ui/renderers';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { defaultDeckStyle, deckStyle, slideSize, type DeckEditRequest, type DecksBridge, type DeckStyle, type SlideDeck } from '../../../contracts/slides.ts';
import { ColorFields, DesignModal, DialogActions, ShapeFields, useSave } from '../design/DesignDialogs.tsx';
import { composeForAssistant } from '../design/MarkupDialog.tsx';
import '../design/design.css';
import { HtmlSlideFrame } from './HtmlSlide.tsx';
import { slideError } from './live-decks.ts';

type Write = (request: DeckEditRequest) => Promise<SlideDeck>;

/** Edits the deck style guide and the header/footer HTML; saving restyles every HTML slide. */
function DeckStyleDialog({ deck, write, onClose }: { deck: SlideDeck; write: Write; onClose: () => void }) {
  const t = useT();
  const [draft, setDraft] = useState<DeckStyle>(deck.style ?? defaultDeckStyle);
  const save = useSave(onClose);
  const update = (patch: Partial<DeckStyle>) => setDraft((previous) => ({ ...previous, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = deckStyle.safeParse(draft);
    if (!parsed.success) { save.setError('Check the style guide values.'); return; }
    void save.run(() => write({ type: 'set_style', id: deck.id, revision: deck.revision, style: parsed.data }), 'Could not save the style guide.');
  };
  return <DesignModal title={t('Deck style guide')} onClose={onClose} className="is-wide">
    <form onSubmit={submit}>
      <h2>{t('Deck style guide')}</h2>
      <ColorFields value={draft.colors} onChange={(colors) => update({ colors })} />
      <ShapeFields draft={draft} update={update} />
      <label>{t('Voice and tone')}<textarea rows={2} maxLength={600} value={draft.tone} onChange={(event) => update({ tone: event.currentTarget.value })} /></label>
      <label>{t('Header HTML')}<textarea className="difm-slide-code" rows={4} maxLength={20_000} spellCheck={false} value={draft.header}
        onChange={(event) => update({ header: event.currentTarget.value })} /></label>
      <label>{t('Footer HTML')}<textarea className="difm-slide-code" rows={4} maxLength={20_000} spellCheck={false} value={draft.footer}
        onChange={(event) => update({ footer: event.currentTarget.value })} /></label>
      <p className="difm-slide-hint">{t('Placeholders: {{page}}, {{total}}, {{title}}, {{section}}, {{source}}. Nav items with data-section match each slide\'s section.')}</p>
      {save.error && <p role="alert">{t(save.error)}</p>}
      <DialogActions busy={save.busy} label={save.busy ? t('Restyling slides…') : t('Save and restyle')} onClose={onClose} />
    </form>
  </DesignModal>;
}

const readDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('Could not read the marked-up image.'));
  reader.readAsDataURL(file);
});

function useMarkupPort({ bridge, deck, slideId, stage, onDone }: {
  bridge: DecksBridge; deck: SlideDeck; slideId: string; stage: { current: HTMLDivElement | null }; onDone: () => void;
}) {
  const t = useT();
  return useMemo<AnnotationCanvasPort>(() => ({
    captureSnapshot: async () => {
      const { dataUrl, width, height } = await bridge.request({ type: 'capture', id: deck.id, slideId });
      return { dataUrl, w: width, h: height };
    },
    captureFrameRect: () => stage.current?.getBoundingClientRect() ?? null,
    onSubmit: async (detail: AnnotationSubmitDetail) => {
      try {
        if (!detail.file) return { ok: false, message: t('Draw on the slide first.') };
        await bridge.request({ type: 'markup_save', id: deck.id, slideId, dataUrl: await readDataUrl(detail.file), note: detail.note });
        const position = deck.slides.findIndex(({ id }) => id === slideId) + 1;
        composeForAssistant(t('Revise slide {position} of the "{deck}" deck using my markup. Read it with slides.capture (deckId {deckId}, slideId {slideId}, markup true), then update the slide with slides.html.update.', {
          position, deck: deck.title, deckId: deck.id, slideId }));
        onDone();
        return { ok: true };
      } catch (problem) { return { ok: false, message: t(slideError(problem, 'Could not save the markup.')) }; }
    },
  }), [bridge, deck, onDone, slideId, stage, t]);
}

/** The owner marks up one slide; the image and note go to the assistant for a revision. */
function SlideMarkupDialog({ bridge, deck, slideId, onClose }: { bridge: DecksBridge; deck: SlideDeck; slideId: string; onClose: () => void }) {
  const t = useT();
  const stage = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const port = useMarkupPort({ bridge, deck, slideId, stage, onDone: onClose });
  const index = deck.slides.findIndex(({ id }) => id === slideId);
  const slide = deck.slides[index]!;
  const width = Math.min(760, window.innerWidth - 120);
  return <DesignModal title={t('Mark up slide {position}', { position: index + 1 })} onClose={onClose} className="is-markup">
    <div className="difm-design-markup-head">
      <h2>{t('Mark up slide {position}', { position: index + 1 })}</h2>
      <p>{t('Draw, box or type on the slide, add a note, then send it to the assistant.')}</p>
    </div>
    <div className="difm-design-markup-stage" ref={stage} style={{ width, height: width * slideSize.height / slideSize.width }}>
      <AnnotationCanvas active port={port} toolbarHost={dock} onActiveChange={(active) => { if (!active) onClose(); }}>
        <HtmlSlideFrame deck={deck} content={slide.content} index={index} label={slide.content.title} />
      </AnnotationCanvas>
    </div>
    <div className="difm-design-markup-dock" ref={setDock} />
    <div className="difm-design-actions"><button type="button" className="difm-button" onClick={onClose}>{t('Close')}</button></div>
  </DesignModal>;
}

export function HtmlDeckTools({ deck, bridge, write, disabled, slideId }: {
  deck: SlideDeck; bridge: DecksBridge; write: Write; disabled: boolean; slideId?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState<'style' | 'markup'>();
  const markable = deck.slides.find(({ id }) => id === slideId)?.content.layout === 'html';
  return <>
    <button type="button" className="difm-button" disabled={disabled} onClick={() => setOpen('style')}>{t('Style guide')}</button>
    <button type="button" className="difm-button" disabled={disabled || !markable} onClick={() => setOpen('markup')}>{t('Mark up slide')}</button>
    {open === 'style' && <DeckStyleDialog deck={deck} write={write} onClose={() => setOpen(undefined)} />}
    {open === 'markup' && slideId && <SlideMarkupDialog bridge={bridge} deck={deck} slideId={slideId} onClose={() => setOpen(undefined)} />}
  </>;
}
