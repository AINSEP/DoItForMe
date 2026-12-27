import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { NotesPage, type NotesOperations, type NotesUi } from '@jini-ai/office/notes/react';
import '@jini-ai/office/notes/styles.css';
import './jini-notes.css';

type Watched = { bridge: NotesOperations; query: string };
const watchedBridges = new WeakMap<NotesOperations, Watched>();

/** One wrapper per bridge: Jini keeps the draft of a failed save for the same bridge object. */
function watched(raw: NotesOperations) {
  const known = watchedBridges.get(raw);
  if (known) return known;
  const entry: Watched = { query: '', bridge: { ...raw, search: (input) => { entry.query = input.query ?? ''; return raw.search(input); } } };
  watchedBridges.set(raw, entry);
  return entry;
}

/** Jini's list says neither that it was cut nor what to do when it is empty, so its two ports add both. */
function listUi(ui: NotesUi, source: Watched | undefined, setCut: (cut: boolean) => void): NotesUi {
  const useNotesRead: NotesUi['useNotesRead'] = (input) => {
    const result = ui.useNotesRead(input);
    const cut = (result?.value as { truncated?: boolean } | undefined)?.truncated === true;
    useEffect(() => {
      if (!cut) return;
      setCut(true);
      return () => setCut(false);
    }, [cut]);
    return result;
  };
  function EmptyState({ useTHook = ui.useT, ...props }: ComponentProps<NotesUi['EmptyState']> & { useTHook?: NotesUi['useT'] }) {
    const t = useTHook();
    return <ui.EmptyState {...props} hint={t(source?.query ? 'Try a different search.' : 'Choose New note to write your first one.')} />;
  }
  return { ...ui, useNotesRead, EmptyState };
}

export function NotesScreen({ bridge, ui }: { bridge?: NotesOperations; ui: NotesUi }) {
  const t = ui.useT();
  const [cut, setCut] = useState(false);
  const source = bridge && watched(bridge);
  const screen = useMemo(() => listUi(ui, source, setCut), [ui, source]);
  if (!source) return <ui.EmptyState title={t('Open Do It For Me in the desktop app to manage notes')} />;
  return <>
    <NotesPage bridge={source.bridge} ui={screen} />
    {cut && <p role="status" className="difm-note-cut">{t('Showing the first 50 matches. Refine your search to see other notes.')}</p>}
  </>;
}
