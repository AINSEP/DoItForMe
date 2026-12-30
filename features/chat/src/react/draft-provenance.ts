import { createContext, useContext, useEffect, useEffectEvent, useState } from 'react';
import type { ChatMessage } from '@jini-ai/chat';
import { acceptedInputEvent } from '@jini-ai/chat/core';
import { appendComposerDiscovery, type ComposerDiscoverySelection, type UseComposerResult } from '@jini-ai/chat/react';
import { createDraftMarks } from './draft-marks.js';
import { createInputWords } from './input-words.js';

/**
 * A skill group runs only for a command the person wrote or picked, at the very start of the message.
 * Learning needs more: the whole message must be their own words. Both answers are kept apart here:
 * the first travels as Jini's composer origin, the second in a store keyed by accepted input id.
 */
const command = '/skill-group-';
type Composer = Pick<UseComposerResult, 'draft' | 'restoreDraft' | 'readDraftOrigin' | 'markDraftProgrammatic'>;
type Marks = ReturnType<typeof createDraftMarks>;
/** This surface's composer and the conversation it shows. Never shared with another surface. */
type Surface = { composer?: Composer; key: string; origin?: string };

/** Call when a composer menu item is picked, after Jini has put its text in the draft. */
function keepPickedGroup({ surface, marks, item, source }: { surface: Surface; marks: Marks }
  & Pick<ComposerDiscoverySelection, 'item' | 'source'>) {
  const { composer, key, origin } = surface;
  const text = item.insertText;
  if (item.kind !== 'skill-group' || !text || !composer) return;
  // The plus menu adds to words already there: the command does not lead, and their own origin stands.
  if (source === 'plus' && composer.draft.trim() && composer.draft !== text) {
    if (origin === 'composer') composer.restoreDraft?.({ draft: appendComposerDiscovery({ draft: composer.draft, insertText: text }), origin });
    return;
  }
  marks.reset(key, text);
  composer.restoreDraft?.({ draft: text, origin: 'composer' });
}

export function createDraftProvenance() {
  const marks = createDraftMarks();
  const words = createInputWords();
  const surface: Surface = { key: '' };
  return {
    open: (conversationId: string | undefined, draft: string) => {
      surface.key = conversationId ?? '';
      marks.open(surface.key, draft);
    },
    observe: (composer: Composer) => {
      surface.composer = composer;
      surface.origin = composer.readDraftOrigin?.();
      marks.update(surface.key, composer.draft);
    },
    noteInsertion: (input: { draft: string; start: number; landed?: () => boolean }) => marks.insert(surface.key, input),
    keepPickedGroup: (selection: Pick<ComposerDiscoverySelection, 'item' | 'source'>) =>
      keepPickedGroup({ surface, marks, ...selection }),
    /** Call before a send, with the text that will be sent. Marks a command that is not the person's own. */
    prepareSend: (composer: Composer, sent = composer.draft) => {
      const { inserted, foreignCommand } = marks.read(surface.key);
      words.expect(sent, composer.readDraftOrigin?.() === 'composer' && !inserted);
      marks.keep(surface.key, sent);
      if (!composer.draft.trimStart().startsWith(command)) return;
      if (foreignCommand || !composer.draft.startsWith(command)) composer.markDraftProgrammatic?.();
    },
    noteQueued: words.noteQueued,
    /** Whether the whole message is the person's own words. Anything unknown is not. */
    ownWords: (message: ChatMessage) => words.claim(message, (message.events ?? [])
      .flatMap((event) => acceptedInputEvent({ event })?.data.id ?? [])),
  };
}

export type DraftProvenance = ReturnType<typeof createDraftProvenance>;
export const DraftProvenanceContext = createContext<DraftProvenance | null>(null);

type Transfer = { types: readonly string[]; getData?: (type: string) => string } | null;
/** The browser's own event: a handler that cancels it keeps the browser from inserting the text. */
type Native = { defaultPrevented: boolean };
type Insertion = { target: EventTarget; data: Transfer; start?: number; nativeEvent?: Native };

function noteComposerInsertion(provenance: DraftProvenance, { target, data, start, nativeEvent }: Insertion) {
  if (!(target instanceof HTMLTextAreaElement) || !target.classList.contains('jini-composer-input')) return;
  // Empty text adds nothing to a textarea.
  if (!data?.types.includes('text/plain') || data.getData?.('text/plain') === '') return;
  // Where a drop lands is not known here, so it counts as landing at the start.
  provenance.noteInsertion({ draft: target.value, start: start ?? 0, landed: () => !nativeEvent?.defaultPrevented });
}

/** Records pasted and dropped text in the composer of one chat surface, before it reaches the draft. */
export function insertionHandlers(provenance: DraftProvenance) {
  return {
    onPasteCapture: ({ target, clipboardData, nativeEvent }: { target: EventTarget; clipboardData: Transfer; nativeEvent?: Native }) =>
      noteComposerInsertion(provenance, { target, data: clipboardData, start: (target as HTMLTextAreaElement).selectionStart, nativeEvent }),
    onDropCapture: ({ target, dataTransfer, nativeEvent }: { target: EventTarget; dataTransfer: Transfer; nativeEvent?: Native }) =>
      noteComposerInsertion(provenance, { target, data: dataTransfer, nativeEvent }),
  };
}

/** One store per chat surface. */
export function useSurfaceProvenance() {
  return useState(createDraftProvenance)[0];
}

export function useDraftProvenance(composer: Composer, conversationId?: string | null, provenance?: DraftProvenance) {
  const surface = useContext(DraftProvenanceContext);
  const used = provenance ?? surface;
  // Opening reads the restored draft once. Later typing must go through observation.
  const readDraft = useEffectEvent(() => composer.draft);
  // Runs before the observation below, so a restored draft is compared with what was seen last.
  useEffect(() => { used?.open(conversationId ?? undefined, readDraft()); }, [used, conversationId]);
  useEffect(() => { used?.observe(composer); }, [used, composer]);
  return used;
}
