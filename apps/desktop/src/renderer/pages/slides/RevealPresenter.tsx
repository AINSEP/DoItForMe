import { useT } from '@jini-ai/ui';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { DecksBridge, SlideDeck } from '../../../contracts/slides.ts';
import { readRevealEvent, revealDocument } from './reveal-document.ts';
import { SlideModal } from './SlideModal.tsx';
import { SlidePreview } from './SlidePreview.tsx';

const keyCommands: Record<string, string> = { ArrowRight: 'next', PageDown: 'next', ArrowLeft: 'prev', PageUp: 'prev', Home: 'first', End: 'last' };

function useReveal(deck: SlideDeck, startIndex: number) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [index, setIndex] = useState(startIndex);
  const current = useRef(startIndex);
  current.current = index;
  // Rebuilt only when the deck changes; reveal reopens on the slide being shown.
  const document = useMemo(() => revealDocument(deck, Math.min(current.current, deck.slides.length - 1)), [deck]);
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const message = readRevealEvent(event.data);
      if (message && ['ready', 'slidechanged'].includes(message.eventName)) setIndex(message.index);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  const command = (method: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ method, args }), '*');
  return { frame, index: Math.min(index, deck.slides.length - 1), document, command };
}

function useElapsed() {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - started) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function NotesPanel({ deck, bridge, index }: { deck: SlideDeck; bridge: DecksBridge; index: number }) {
  const t = useT();
  const elapsed = useElapsed();
  const next = deck.slides[index + 1];
  return <aside aria-label={t('Presenter notes')}>
    <p className="difm-slide-timer" aria-label={t('Elapsed time')}>{elapsed}</p>
    <h3>{t('Next slide')}</h3>
    {next ? <SlidePreview bridge={bridge} content={next.content} theme={deck.theme} deck={deck} index={index + 1} previewOnly /> : <p>{t('End of deck')}</p>}
    <h3>{t('Speaker notes')}</h3>
    <p className="difm-slide-notes">{deck.slides[index]?.content.notes || t('No speaker notes.')}</p>
  </aside>;
}

/** Presents an HTML deck with reveal.js in a sandboxed frame, with a presenter view (next slide, notes, timer) beside it. */
export function RevealPresenter({ deck, bridge, startIndex, onClose }: { deck: SlideDeck; bridge: DecksBridge; startIndex: number; onClose: () => void }) {
  const t = useT();
  const { frame, index, document, command } = useReveal(deck, startIndex);
  const [presenterView, setPresenterView] = useState(true);
  const fullscreen = () => { frame.current?.focus(); void frame.current?.requestFullscreen().catch(() => {}); };
  const forward = (event: KeyboardEvent<HTMLDialogElement>) => {
    const method = event.target instanceof HTMLButtonElement ? undefined : keyCommands[event.key];
    if (method) { event.preventDefault(); command(method); }
  };
  return <SlideModal title={t('Presenter view · {title}', { title: deck.title })} className="difm-slide-presenter" onClose={onClose} onKeyDown={forward}>
    <div className="difm-slide-dialog-header">
      <h2>{deck.title}</h2>
      <div className="difm-slide-nav" aria-label={t('Slide navigation')}>
        <button type="button" className="difm-button" disabled={index <= 0} onClick={() => command('prev')}>{t('Previous')}</button>
        <span aria-live="polite">{index + 1} / {deck.slides.length}</span>
        <button type="button" className="difm-button" disabled={index + 1 >= deck.slides.length} onClick={() => command('next')}>{t('Next')}</button>
      </div>
      <button type="button" className="difm-button" aria-pressed={presenterView} onClick={() => setPresenterView(!presenterView)}>{t('Presenter view')}</button>
      <button type="button" className="difm-button" onClick={fullscreen}>{t('Full screen')}</button>
      <button type="button" autoFocus className="difm-button" onClick={onClose}>{t('Exit presentation')}</button>
    </div>
    <div className="difm-slide-presenter-body" data-audience={presenterView ? undefined : 'true'}>
      <div className="difm-slide-reveal">
        <iframe ref={frame} sandbox="allow-scripts" allow="fullscreen" title={t('Presentation')} srcDoc={document} />
      </div>
      {presenterView && <NotesPanel deck={deck} bridge={bridge} index={index} />}
    </div>
  </SlideModal>;
}
