import { openRoute } from '@difm/contracts/route-location';
import type { DocumentsUi } from '../ports.js';
import { useCallback, useState } from 'react';
import type { LibraryBridge } from '../ports.js';
import type { DeckSummary } from '@difm/contracts';
import { libraryFileHref } from '@difm/contracts';
import { DeckEditor, type OfficeBridge } from './DeckEditor.js';
import { DeckTitleDialog } from './DeckTitleDialog.js';
import { useDeckList } from './live-decks.js';
import { deckIdFromHash, presentationFromHash, slidesHash } from '@difm/contracts';
import { themes } from './slide-design.js';
import { openPresentations, presentationNotes } from './presentation-import.js';
import './slides.css';

function DeckTile({ ui, deck }: { deck: DeckSummary } & { ui: DocumentsUi }) {
  const { useFormats } = ui;
  const { number, t } = useFormats();
  const theme = themes[deck.theme];
  return <li><a className="difm-slide-tile" href={slidesHash(deck.slug ?? deck.id)}>
    <div className="difm-slide-tile-cover" style={{ background: theme.background, color: theme.ink, borderBlockStartColor: theme.accent }}>
      <strong>{deck.title}</strong>
    </div>
    <div className="difm-slide-tile-detail">{t(deck.slideCount === 1 ? '{count} slide' : '{count} slides', { count: number(deck.slideCount) })} <span>{t(theme.label)}</span></div>
  </a></li>;
}

function ImportedPresentations({ ui, library }: { library: LibraryBridge } & { ui: DocumentsUi }) {
  const { useT, useLibraryQuery } = ui;
  const t = useT();
  const read = useCallback(() => library.request({ type: 'list', filter: { query: '.pptx', limit: 100 } }), [library]);
  const presentations = useLibraryQuery({ bridge: library, read })?.data?.items.filter(({ name }) => /\.pptx$/iu.test(name)) ?? [];
  if (!presentations.length) return null;
  return <section className="difm-slides-imports">
    <h2>{t('Imported presentations')}</h2>
    <ul>{presentations.map(({ id, name }) => <li key={id}><a href={libraryFileHref(id)}>{name}</a></li>)}</ul>
  </section>;
}

function usePresentationDrop(ui: DocumentsUi, library?: LibraryBridge) {
  const { useFormats, useLibraryAction, useFileDrop, importMessage, dropLibraryFiles, importDeck, libraryError } = ui;
  const { t, locale, number } = useFormats();
  const action = useLibraryAction();
  const receive = (files: File[]) => void action.run({ work: async () => {
    const accepted = files.filter(({ name }) => /\.pptx$/iu.test(name));
    if (!accepted.length) throw new Error('Drop PowerPoint (.pptx) files');
    const outcome = await openPresentations({ drop: (file) => dropLibraryFiles(library!, [file]), importDeck, describe: libraryError }, accepted);
    const notes = presentationNotes(outcome, { t, number });
    const [only] = outcome.decks;
    // A single deck opens straight away, unless there is something to read on this page first.
    if (only && accepted.length === 1 && !notes.length) openRoute(slidesHash(only.slug ?? only.id));
    const skipped = accepted.length !== files.length ? t('Skipped unsupported files.') : '';
    return [importMessage(outcome.result, t, locale), ...notes, skipped].filter(Boolean).join(' ');
  } });
  const drop = useFileDrop(receive, !library || action.busy);
  return { ...drop, ...action, receive };
}

function PresentationDropStatus({ ui, drop }: { drop: ReturnType<typeof usePresentationDrop> } & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    {drop.error && <p role="alert">{t(drop.error)}</p>}
    {drop.status && <p role="status">{drop.status}</p>}
  </>;
}

function DeckListHeading({ ui, drop, library, create }: { ui: DocumentsUi; drop: ReturnType<typeof usePresentationDrop>; library?: LibraryBridge; create: () => void }) {
  const { useT, PageHeading, IconButton, ImportButton, FileDropHint } = ui;
  const t = useT();
  return <>
    <PageHeading title={t('Slides')} actions={<>
      {library && <ImportButton label={t('Import files')} accept=".pptx" busy={drop.busy} onFiles={drop.receive} />}
      <IconButton className="difm-button is-primary" label={t('New deck')} icon="add-line" onClick={create} />
    </>} />
    {(drop.over || drop.busy) && <FileDropHint label={t('Drop PowerPoint (.pptx) files')} over={drop.over} busy={drop.busy} />}
  </>;
}

function DeckListError({ ui, error, loaded, retry }: { ui: DocumentsUi; error: string; loaded: boolean; retry: () => void }) {
  const { useT } = ui;
  const t = useT();
  if (!error) return null;
  return <>
    <p role="alert">{t(error)}</p>
    {!loaded && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}
  </>;
}

function DeckList({ ui, useDeckListHook = useDeckList, usePresentationDropHook = usePresentationDrop, bridge }: { bridge: OfficeBridge } & { ui: DocumentsUi; useDeckListHook?: typeof useDeckList; usePresentationDropHook?: typeof usePresentationDrop }) {
  const { useT, EmptyState } = ui;
  const t = useT();
  const { value: decks, error, retry } = useDeckListHook(bridge.decks);
  const { library } = bridge;
  const drop = usePresentationDropHook(ui, library);
  const [creating, setCreating] = useState(false);
  return <section className="difm-deck-list" {...drop.handlers}>
    <DeckListHeading ui={ui} drop={drop} library={library} create={() => setCreating(true)} />
    <DeckListError ui={ui} error={error} loaded={decks !== undefined} retry={retry} />
    <PresentationDropStatus ui={ui} drop={drop} />
    {library && <ImportedPresentations ui={ui} library={library} />}
    {decks ? (decks.length ? <ul>{decks.map((deck) => <DeckTile ui={ui} key={deck.id} deck={deck} />)}</ul>
      : <EmptyState title={t('No decks yet')} hint={t('Create a deck or ask the assistant to outline one.')} />) : !error && <p role="status">{t('Loading decks…')}</p>}
    {creating && <DeckTitleDialog ui={ui} onClose={() => setCreating(false)} onSave={async (title) => {
      const { id, slug } = await ui.createDeck(title);
      openRoute(slidesHash(slug ?? id));
    }} />}
  </section>;
}

export default function SlidesPage({ ui, bridge, itemId }: { bridge?: OfficeBridge; itemId?: string } & { ui: DocumentsUi }) {
  const { useT, usePageHash } = ui;
  const t = useT();
  const hash = usePageHash();
  if (!bridge) return <p role="status">{t('Slides are unavailable.')}</p>;
  const routedId = deckIdFromHash(hash);
  const item = itemId ?? routedId;
  return item ? <DeckEditor ui={ui} key={item} bridge={bridge} id={item} presentation={item === routedId ? presentationFromHash(hash) : undefined} />
    : <DeckList ui={ui} bridge={bridge} />;
}
