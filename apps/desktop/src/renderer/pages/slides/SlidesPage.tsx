import { useEffect, useState } from 'react';
import type { DecksBridge, DeckSummary } from '../../../contracts/slides.ts';
import { PageHeading } from '../PageLayout.tsx';
import { DeckEditor, type OfficeBridge } from './DeckEditor.tsx';
import { DeckTitleDialog } from './DeckTitleDialog.tsx';
import { useDeckList } from './live-decks.ts';
import { deckIdFromHash, slidesHash } from './routes.ts';
import { themes } from './slide-design.ts';
import './slides.css';

function DeckTile({ deck }: { deck: DeckSummary }) {
  const theme = themes[deck.theme];
  return <li><a className="difm-slide-tile" href={slidesHash(deck.id)}>
    <div className="difm-slide-tile-cover" style={{ background: theme.background, color: theme.ink, borderBlockStartColor: theme.accent }}>
      <strong>{deck.title}</strong>
    </div>
    <div className="difm-slide-tile-detail">{deck.slideCount} {deck.slideCount === 1 ? 'slide' : 'slides'} <span>{theme.label}</span></div>
  </a></li>;
}

function DeckList({ bridge }: { bridge: DecksBridge }) {
  const { value: decks, error } = useDeckList(bridge);
  const [creating, setCreating] = useState(false);
  return <section className="difm-deck-list">
    <PageHeading title="Slides" actions={<button type="button" className="difm-button is-primary" onClick={() => setCreating(true)}>New deck</button>} />
    {error && <p role="alert">{error}</p>}
    {decks ? (decks.length ? <ul>{decks.map((deck) => <DeckTile key={deck.id} deck={deck} />)}</ul>
      : <p>Create a deck or ask the assistant to outline one.</p>) : !error && <p role="status">Loading decks…</p>}
    {creating && <DeckTitleDialog onClose={() => setCreating(false)} onSave={async (title) => {
      const { id } = await bridge.request({ type: 'create', title });
      location.hash = slidesHash(id);
    }} />}
  </section>;
}

export default function SlidesPage({ bridge }: { bridge?: OfficeBridge }) {
  const [id, setId] = useState(() => deckIdFromHash(location.hash));
  useEffect(() => {
    const read = () => setId(deckIdFromHash(location.hash));
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!bridge) return <p role="status">Slides are unavailable.</p>;
  return id ? <DeckEditor key={id} bridge={bridge} id={id} /> : <DeckList bridge={bridge.decks} />;
}
