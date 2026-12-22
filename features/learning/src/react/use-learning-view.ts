import { useEffect, useState } from 'react';
import type { LearningEvent, LearningFeedPage, LearningSettingsState } from '@difm/contracts/learning';

export type LearningTab = 'needs-review' | 'feed';

/** The commands the page uses. The desktop renderer binds these to the same registry commands the assistant calls. */
export type LearningCommands = {
  feed: (input: { status?: LearningEvent['status']; query?: string; targetKey?: string; offset?: number }) => Promise<LearningFeedPage>;
  undo: (input: { id: string }) => Promise<LearningEvent>;
  undoGroup: (input: { id: string }) => Promise<{ undone: number }>;
  edit: (input: { id: string; text: string }) => Promise<LearningEvent>;
  decide: (input: { id: string; accept: boolean }) => Promise<LearningEvent>;
  settings: () => Promise<LearningSettingsState>;
  saveSettings: (input: Partial<Pick<LearningSettingsState, 'autoApply' | 'paused' | 'dailyCap'>>) => Promise<LearningSettingsState>;
  onChanged: (listener: () => void) => () => void;
};

const message = (error: unknown) => error instanceof Error ? error.message
  .replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '')
  .replace(/^Cannot run operation learning\.[\w.]+\. /u, '') : 'That did not work.';

function useFeed({ commands, tab, query, targetKey, offset, revision }: { commands: LearningCommands; tab: LearningTab; query: string; targetKey?: string; offset: number; revision: number }) {
  const [page, setPage] = useState<LearningFeedPage>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    commands.feed({ status: tab === 'needs-review' ? 'pending' : undefined, query: query || undefined, targetKey, offset }).then((next) => {
      if (active) { setPage(next); setError(''); }
    }, (failure: unknown) => { if (active) setError(message(failure)); });
    return () => { active = false; };
  }, [commands, tab, query, targetKey, offset, revision]);
  return { page, error };
}

/** `targetKey` narrows the page to one memory's history, as linked from Memory. */
export function useLearningView({ commands, targetKey }: { commands: LearningCommands; targetKey?: string }) {
  const [tab, setTab] = useState<LearningTab>(targetKey ? 'feed' : 'needs-review');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<LearningSettingsState>();
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => commands.onChanged(refresh), [commands]);
  useEffect(() => {
    let active = true;
    void commands.settings().then((value) => { if (active) setSettings(value); }, () => undefined);
    return () => { active = false; };
  }, [commands, revision]);
  const { page, error } = useFeed({ commands, tab, query, targetKey, offset, revision });
  const [actionError, setActionError] = useState('');
  const run = async <T,>(work: () => Promise<T>) => {
    setBusy(true); setActionError('');
    try { return await work(); } catch (failure) { setActionError(message(failure)); return undefined; } finally { setBusy(false); refresh(); }
  };
  return {
    tab, query, offset, targetKey, page, error: actionError || error, busy, settings, selectedId,
    selected: page?.events.find(({ id }) => id === selectedId),
    select: (id?: string) => { setActionError(''); setSelectedId(id); },
    setTab: (next: LearningTab) => { setActionError(''); setTab(next); setOffset(0); setSelectedId(undefined); },
    setQuery: (next: string) => { setQuery(next); setOffset(0); },
    setOffset,
    undo: (id: string) => run(() => commands.undo({ id })),
    undoGroup: (id: string) => run(() => commands.undoGroup({ id })),
    edit: (input: { id: string; text: string }) => run(() => commands.edit(input)),
    decide: (input: { id: string; accept: boolean }) => run(() => commands.decide(input)),
    saveSettings: (input: Parameters<LearningCommands['saveSettings']>[0]) => run(async () => { setSettings(await commands.saveSettings(input)); }),
  };
}
export type LearningView = ReturnType<typeof useLearningView>;
