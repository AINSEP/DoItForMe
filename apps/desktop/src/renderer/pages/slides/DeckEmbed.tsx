import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import { z } from 'zod/v3';
import { chatDeckComponentId, type DecksBridge, type SlideDeck } from '../../../contracts/slides.ts';
import { readBridge } from '../../bridge.ts';
import { slideError, useDeck } from './live-decks.ts';
import { slidesHash } from './routes.ts';
import { SlidePreview } from './SlidePreview.tsx';
import './slides.css';

export function SlideNav({ index, count, select }: { index: number; count: number; select: (index: number) => void }) {
  const t = useT();
  return <div className="difm-slide-nav" aria-label={t('Slide navigation')}>
    <button type="button" className="difm-button" disabled={index <= 0} onClick={() => select(index - 1)}>{t('Previous')}</button>
    <span aria-live="polite">{index + 1} / {count}</span>
    <button type="button" className="difm-button" disabled={index + 1 >= count} onClick={() => select(index + 1)}>{t('Next')}</button>
  </div>;
}

function EmbeddedSlides({ deck, bridge, allowUndo, onWrite }: {
  deck: SlideDeck; bridge: DecksBridge; allowUndo: boolean; onWrite: (deck: SlideDeck) => void;
}) {
  const t = useT();
  const [selected, setSelected] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const index = Math.min(selected, deck.slides.length - 1);
  const undo = async () => {
    setPending(true);
    setError('');
    try { onWrite(await bridge.request({ type: 'undo', id: deck.id, revision: deck.revision })); }
    catch (problem) { setError(slideError(problem, 'Could not undo the deck change.')); }
    finally { setPending(false); }
  };
  return <>
    {deck.slides[index] ? <SlidePreview bridge={bridge} content={deck.slides[index].content} theme={deck.theme} deck={deck} index={index} />
      : <p role="status">{t('The assistant is building this deck. Slides appear here as they are added.')}</p>}
    <div className="difm-slide-embed-controls">
      <SlideNav index={Math.max(0, index)} count={Math.max(1, deck.slides.length)} select={setSelected} />
      <a className="difm-button" href={slidesHash(deck.id)}>{t('Open in Slides')}</a>
      {allowUndo && <button type="button" className="difm-button" onClick={() => void undo()} disabled={pending || !deck.canUndo}>{t('Undo deck change')}</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </>;
}

function DeckEmbedStatus({ available, error }: { available: boolean; error: string }) {
  const t = useT();
  if (error) return <p role="alert">{error}</p>;
  return <p role="status">{available ? t('Opening deck…') : t('Slides are unavailable.')}</p>;
}

export function DeckEmbed({ deckId, title, allowUndo }: { deckId: string; title?: string; allowUndo?: boolean }) {
  const t = useT();
  const bridge = readBridge({ win: window })?.decks;
  const { deck, error, setWritten } = useDeck(bridge, deckId);
  return <section className="difm-slide-embed">
    <h3>{deck?.title ?? title ?? t('Slide deck')}</h3>
    {deck && bridge
      ? <EmbeddedSlides key={deckId} deck={deck} bridge={bridge} allowUndo={Boolean(allowUndo)} onWrite={setWritten} />
      : <DeckEmbedStatus available={Boolean(bridge)} error={error} />}
  </section>;
}

const propsSchema = z.object({ deckId: z.string().uuid(), title: z.string() });
export const chatDeckEntry = {
  id: chatDeckComponentId, provider: 'desktop', capabilities: ['slide decks'], propsSchema,
  Component: (props: Record<string, unknown>) => <DeckEmbed {...propsSchema.parse(props)} allowUndo />,
};
