import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { QuickNoteDetails, type NotesOperations, type NotesUi } from '@jini-ai/office/notes/react';
import '@jini-ai/office/notes/styles.css';
import './jini-notes.css';

type Panel = {
  ui: NotesUi; slot: HTMLElement | null; open: boolean;
  opened(close?: () => void): void; close(): void; typed(event: FormEvent): void;
};
const PanelContext = createContext<Panel | null>(null);

/** Reports the panel open while it is mounted, and gives the focus back to what opened it. */
function useOpenPanel(close: () => void) {
  const panel = useContext(PanelContext)!;
  const t = panel.ui.useT();
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    panel.opened(close);
    return () => { panel.opened(undefined); opener?.focus(); };
  }, []);
  return { panel, t };
}

/** Draws what Jini would open as a dialog as a panel beside the note. */
function SidePanel({ title, close, children, useOpen = useOpenPanel }: ComponentProps<NotesUi['PageDialog']> & { useOpen?: typeof useOpenPanel }) {
  const { panel, t } = useOpen(close);
  const { IconButton } = panel.ui;
  return panel.slot && createPortal(<aside className="difm-quick-note-details" aria-label={title} onInputCapture={panel.typed}
    onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) { event.stopPropagation(); close(); } }}>
    <header><h2>{title}</h2><IconButton autoFocus icon="close-line" label={t('Close')} onClick={close} /></header>
    {children}
  </aside>, panel.slot);
}

/** Pressing the button that opened the panel closes it again. */
function PanelButton(props: ComponentProps<NotesUi['IconButton']>) {
  const panel = useContext(PanelContext)!;
  const { IconButton } = panel.ui;
  if (props.icon !== 'links-line') return <IconButton {...props} label={props.label} />;
  return <IconButton {...props} label={props.label} aria-expanded={panel.open} onClick={(event) => { if (panel.open) panel.close(); else props.onClick?.(event); }} />;
}

/**
 * Jini sends the typed tags as they are, so a tag the assistant added while they were being typed would be
 * lost. Whatever appeared on the note since the first keystroke is added back before saving.
 */
function useKeptTags(ui: NotesUi) {
  const latest = useRef<string[]>([]);
  const whenTyped = useRef<string[]>(undefined);
  const edits = useRef(0);
  const useNotesRead: NotesUi['useNotesRead'] = (input) => {
    const result = ui.useNotesRead(input);
    const tags = (result?.value as { tags?: string[] } | undefined)?.tags;
    if (tags) latest.current = tags;
    return result;
  };
  const mutateNote: NotesUi['mutateNote'] = async (input) => {
    const seen = whenTyped.current;
    const added = seen && input.operation === 'update' ? latest.current.filter((tag) => !seen.includes(tag) && !input.tags.includes(tag)) : [];
    const sent = edits.current;
    const saved = await ui.mutateNote(input.operation === 'update' ? { ...input, tags: [...input.tags, ...added] } : input);
    // Typing that carried on during the save is measured from what was saved.
    whenTyped.current = edits.current === sent ? undefined : saved?.tags;
    return saved;
  };
  const typed = (event: FormEvent) => {
    if ((event.target as HTMLInputElement).type !== 'text') return;
    edits.current += 1;
    whenTyped.current ??= latest.current;
  };
  // Closing drops what was typed, so what the note held back then says nothing about the next edit.
  const forget = () => { whenTyped.current = undefined; };
  return { useNotesRead, mutateNote, typed, forget };
}

function usePanel(ui: NotesUi, slot: HTMLElement | null) {
  const t = ui.useT();
  const [open, setOpen] = useState(false);
  const closer = useRef<() => void>(undefined);
  const kept = useKeptTags(ui);
  const panelUi = useMemo<NotesUi>(() => ({ ...ui, PageDialog: SidePanel, IconButton: PanelButton, useNotesRead: kept.useNotesRead,
    mutateNote: kept.mutateNote,
    // Jini prints this text as it gets it, so it is translated here.
    notesError: (input) => t(ui.notesError(input)) }), [ui, t]);
  const panel: Panel = { ui, slot, open, typed: kept.typed, close: () => closer.current?.(),
    opened: (close) => { closer.current = close; setOpen(Boolean(close)); if (!close) kept.forget(); } };
  return { panel, panelUi };
}

export function QuickNotePanelButton({ id, notes, ui, slot, usePanelHook = usePanel }: {
  id: string; notes: NotesOperations; ui: NotesUi; slot: HTMLElement | null; usePanelHook?: typeof usePanel;
}) {
  const { panel, panelUi } = usePanelHook(ui, slot);
  return <PanelContext.Provider value={panel}><QuickNoteDetails id={id} notes={notes} ui={panelUi} /></PanelContext.Provider>;
}
