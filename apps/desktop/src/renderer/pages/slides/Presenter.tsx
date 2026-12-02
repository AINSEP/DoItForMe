import { useT } from '@jini-ai/ui';
import { useState, type KeyboardEvent } from 'react';
import type { DecksBridge, SlideDeck } from '../../../contracts/slides.ts';
import { SlideNav } from './DeckEmbed.tsx';
import { SlideModal } from './SlideModal.tsx';
import { SlidePreview } from './SlidePreview.tsx';

function keyDestination(event: KeyboardEvent<HTMLDialogElement>, index: number, count: number) {
  switch (event.key) {
    case 'ArrowRight':
    case 'PageDown': return index + 1;
    case ' ': return event.target instanceof HTMLButtonElement ? undefined : index + 1;
    case 'ArrowLeft':
    case 'PageUp': return index - 1;
    case 'Home': return 0;
    case 'End': return count - 1;
  }
}

export function Presenter({ deck, bridge, startIndex, onClose }: {
  deck: SlideDeck; bridge: DecksBridge; startIndex: number; onClose: () => void;
}) {
  const t = useT();
  const [position, setPosition] = useState(startIndex);
  const index = Math.min(position, deck.slides.length - 1);
  const select = (next: number) => setPosition(Math.max(0, Math.min(deck.slides.length - 1, next)));
  const current = deck.slides[index]!.content;
  const next = deck.slides[index + 1]?.content;
  return <SlideModal title={t('Presenter view · {title}', { title: deck.title })} className="difm-slide-presenter" onClose={onClose}
    onKeyDown={(event) => {
      const destination = keyDestination(event, index, deck.slides.length);
      if (destination !== undefined) { event.preventDefault(); select(destination); }
    }}>
    <div className="difm-slide-dialog-header">
      <h2>{deck.title}</h2>
      <SlideNav index={index} count={deck.slides.length} select={select} />
      <button type="button" autoFocus className="difm-button" onClick={onClose}>{t('Exit presentation')}</button>
    </div>
    <div className="difm-slide-presenter-body">
      <div tabIndex={0} role="region" aria-label={t('Current slide')}><SlidePreview bridge={bridge} content={current} theme={deck.theme} /></div>
      <aside>
        <h3>{t('Next slide')}</h3>
        {next ? <SlidePreview bridge={bridge} content={next} theme={deck.theme} /> : <p>{t('End of deck')}</p>}
        <h3>{t('Speaker notes')}</h3>
        <p className="difm-slide-notes">{current.notes || t('No speaker notes.')}</p>
      </aside>
    </div>
  </SlideModal>;
}
