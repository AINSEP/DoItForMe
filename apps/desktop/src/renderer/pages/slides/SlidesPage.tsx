import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { DecksBridge, DeckSummary } from '../../../contracts/slides.ts';
import { IconButton } from '../../components/IconButton.tsx';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { DeckEditor, type OfficeBridge } from './DeckEditor.tsx';
import { DeckTitleDialog } from './DeckTitleDialog.tsx';
import { useDeckList } from './live-decks.ts';
import { deckIdFromHash, slidesHash } from './routes.ts';
import { themes } from './slide-design.ts';
import './slides.css';

function DeckTile({ deck }: { deck: DeckSummary }) {
  const { number, t } = useFormats();
  const theme = themes[deck.theme];
  return <li><a className="difm-slide-tile" href={slidesHash(deck.id)}>
    <div className="difm-slide-tile-cover" style={{ background: theme.background, color: theme.ink, borderBlockStartColor: theme.accent }}>
      <strong>{deck.title}</strong>
    </div>
    <div className="difm-slide-tile-detail">{t(deck.slideCount === 1 ? '{count} slide' : '{count} slides', { count: number(deck.slideCount) })} <span>{t(theme.label)}</span></div>
  </a></li>;
}

function DeckList({ bridge }: { bridge: DecksBridge }) {
  const t = useT();
  const { value: decks, error } = useDeckList(bridge);
  const [creating, setCreating] = useState(false);
  return <section className="difm-deck-list">
    <PageHeading title={t('Slides')} actions={<IconButton className="difm-button is-primary" label={t('New deck')} icon="add-line" onClick={() => setCreating(true)} />} />
    {error && <p role="alert">{t(error)}</p>}
    {decks ? (decks.length ? <ul>{decks.map((deck) => <DeckTile key={deck.id} deck={deck} />)}</ul>
      : <EmptyState title={t('No decks yet')} hint={t('Create a deck or ask the assistant to outline one.')} />) : !error && <p role="status">{t('Loading decks…')}</p>}
    {creating && <DeckTitleDialog onClose={() => setCreating(false)} onSave={async (title) => {
      const { id } = await bridge.request({ type: 'create', title });
      location.hash = slidesHash(id);
    }} />}
  </section>;
}

export default function SlidesPage({ bridge, itemId }: { bridge?: OfficeBridge; itemId?: string }) {
  const t = useT();
  const [id, setId] = useState(() => deckIdFromHash(location.hash));
  useEffect(() => {
    const read = () => setId(deckIdFromHash(location.hash));
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!bridge) return <p role="status">{t('Slides are unavailable.')}</p>;
  const item = itemId ?? id;
  return item ? <DeckEditor key={item} bridge={bridge} id={item} /> : <DeckList bridge={bridge.decks} />;
}
