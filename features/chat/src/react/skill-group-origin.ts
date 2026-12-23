import { useEffect } from 'react';
import type { ComposerDiscoverySelection, UseComposerResult } from '@jini-ai/chat/react';

/**
 * A skill group runs only for a command the person wrote or picked, at the very start of the message.
 * Jini counts a menu pick as text written by code, and pasted text as typed, so both are corrected here.
 */
const command = '/skill-group-';
type Composer = Pick<UseComposerResult, 'draft' | 'restoreDraft' | 'markDraftProgrammatic'>;
/** The app has one composer. */
let current: Composer | undefined;
let pastedAtStart = false;

export function noteComposerPaste({ draft, start }: { draft: string; start: number }) {
  const firstWordEnd = draft.search(/\s/u);
  if (start <= (firstWordEnd < 0 ? draft.length : firstWordEnd)) pastedAtStart = true;
}

/** Call when a composer menu item is picked, after Jini has put its text in the draft. */
export function keepPickedGroup({ item, source }: Pick<ComposerDiscoverySelection, 'item' | 'source'>) {
  const text = item.insertText;
  if (item.kind !== 'skill-group' || !text || !current) return;
  // The plus menu adds to words already there, so the command does not lead and their origin stands.
  if (source === 'plus' && current.draft.trim() && current.draft !== text) return;
  pastedAtStart = false;
  current.restoreDraft?.({ draft: text, origin: 'composer' });
}

/** Call before a send. A command that was pasted, or that has space before it, is not the person's own. */
export function checkGroupOrigin(composer: Composer) {
  if (!composer.draft.trimStart().startsWith(command)) return;
  if (pastedAtStart || !composer.draft.startsWith(command)) composer.markDraftProgrammatic?.();
}

export function useGroupOrigin(composer: Composer) {
  useEffect(() => {
    current = composer;
    if (!composer.draft) pastedAtStart = false;
    return () => { current = undefined; };
  }, [composer]);
}
