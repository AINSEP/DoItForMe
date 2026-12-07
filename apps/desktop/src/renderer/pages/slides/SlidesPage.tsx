import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useState } from 'react';
import type { LibraryBridge } from '../../../contracts/library.ts';
import type { DeckSummary } from '../../../contracts/slides.ts';
import { dropLibraryFiles } from '../../bridge.ts';
import { FileDropHint, useFileDrop } from '../../components/FileDrop.tsx';
import { libraryFileHref } from '../../../features/files/contracts/index.ts';
import { importMessage } from '../../shared/library-ui.ts';
import { useLibraryAction, useLibraryQuery } from '@difm/library-media/react';
import { IconButton } from '../../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../../shared/PageLayout.tsx';
import { DeckEditor, type OfficeBridge } from './DeckEditor.tsx';
import { DeckTitleDialog } from './DeckTitleDialog.tsx';
import { useDeckList } from './live-decks.ts';
import { deckIdFromHash, presentationFromHash, slidesHash } from './routes.ts';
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

function ImportedPresentations({ library }: { library: LibraryBridge }) {
  const t = useT();
  const read = useCallback(() => library.request({ type: 'list', filter: { query: '.pptx', limit: 100 } }), [library]);
  const presentations = useLibraryQuery({ bridge: library, read })?.data?.items.filter(({ name }) => /\.pptx$/iu.test(name)) ?? [];
  if (!presentations.length) return null;
  return <section className="difm-slides-imports">
    <h2>{t('Imported presentations')}</h2>
    <ul>{presentations.map(({ id, name }) => <li key={id}><a href={libraryFileHref(id)}>{name}</a></li>)}</ul>
  </section>;
}

function usePresentationDrop(library?: LibraryBridge) {
  const { t, locale } = useFormats();
  const action = useLibraryAction();
  const drop = useFileDrop((files) => void action.run({ work: async () => {
    const accepted = files.filter(({ name }) => /\.pptx$/iu.test(name));
    if (!accepted.length) throw new Error('Drop PowerPoint (.pptx) files');
    const summary = importMessage(await dropLibraryFiles(library!, accepted), t, locale);
    return [summary, accepted.length !== files.length ? t('Skipped unsupported files.') : ''].filter(Boolean).join(' ');
  } }), !library || action.busy);
  return { ...drop, ...action };
}

function PresentationDropStatus({ drop }: { drop: ReturnType<typeof usePresentationDrop> }) {
  const t = useT();
  return <>
    {drop.error && <p role="alert">{t(drop.error)}</p>}
    {drop.status && <p role="status">{drop.status}</p>}
  </>;
}

function DeckList({ bridge }: { bridge: OfficeBridge }) {
  const t = useT();
  const { value: decks, error } = useDeckList(bridge.decks);
  const { library } = bridge;
  const drop = usePresentationDrop(library);
  const [creating, setCreating] = useState(false);
  return <section className="difm-deck-list" {...drop.handlers}>
    <PageHeading title={t('Slides')} actions={<IconButton className="difm-button is-primary" label={t('New deck')} icon="add-line" onClick={() => setCreating(true)} />} />
    {library && <FileDropHint label={t('Drop PowerPoint (.pptx) files')} over={drop.over} busy={drop.busy} />}
    {error && <p role="alert">{t(error)}</p>}
    <PresentationDropStatus drop={drop} />
    {library && <ImportedPresentations library={library} />}
    {decks ? (decks.length ? <ul>{decks.map((deck) => <DeckTile key={deck.id} deck={deck} />)}</ul>
      : <EmptyState title={t('No decks yet')} hint={t('Create a deck or ask the assistant to outline one.')} />) : !error && <p role="status">{t('Loading decks…')}</p>}
    {creating && <DeckTitleDialog onClose={() => setCreating(false)} onSave={async (title) => {
      const { id } = await bridge.decks.request({ type: 'create', title });
      location.hash = slidesHash(id);
    }} />}
  </section>;
}

export default function SlidesPage({ bridge, itemId }: { bridge?: OfficeBridge; itemId?: string }) {
  const t = useT();
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const read = () => setHash(location.hash);
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (!bridge) return <p role="status">{t('Slides are unavailable.')}</p>;
  const routedId = deckIdFromHash(hash);
  const item = itemId ?? routedId;
  return item ? <DeckEditor key={item} bridge={bridge} id={item} presentation={item === routedId ? presentationFromHash(hash) : undefined} />
    : <DeckList bridge={bridge} />;
}
