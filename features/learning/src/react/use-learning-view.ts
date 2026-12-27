import { useEffect, useState } from 'react';
import type { LearningEvent, LearningFeedPage, LearningSettingsState } from '@difm/contracts/learning';

export type LearningTab = 'needs-review' | 'feed' | 'tidy-up';

/** The commands the page uses. The desktop renderer binds these to the same registry commands the assistant calls. */
export type LearningCommands = {
  feed: (input: { status?: LearningEvent['status']; kind?: LearningEvent['kind']; query?: string; offset?: number }) => Promise<LearningFeedPage>;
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

function useFeed({ commands, tab, query, offset, revision }: { commands: LearningCommands; tab: LearningTab; query: string; offset: number; revision: number }) {
  const [result, setResult] = useState<{ tab: LearningTab; page: LearningFeedPage }>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    commands.feed({ status: tab === 'needs-review' ? 'pending' : undefined, kind: tab === 'tidy-up' ? 'curator' : undefined, query: query || undefined, offset }).then((next) => {
      if (active) { setResult({ tab, page: next }); setError(''); }
    }, (failure: unknown) => { if (active) setError(message(failure)); });
    return () => { active = false; };
  }, [commands, tab, query, offset, revision]);
  return { page: result?.tab === tab ? result.page : undefined, error };
}

/** The tab lives in the address, so a click, the assistant, a reload and Back all move the same thing. */
export function useLearningView({ commands, tab: addressTab, onTabChange, item }: {
  commands: LearningCommands; tab: string; onTabChange: (tab: LearningTab) => void;
  /** An entry the address asks to open; one that is gone or already decided simply selects nothing. */
  item?: string | undefined;
}) {
  const tab = addressTab as LearningTab;
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [selectedId, setSelectedId] = useState(item);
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
  const { page, error } = useFeed({ commands, tab, query, offset, revision });
  const [actionError, setActionError] = useState('');
  const startOver = () => { setActionError(''); setOffset(0); setSelectedId(undefined); };
  // The address can change without a click here, so reset during render, before the next feed read.
  const [shownTab, setShownTab] = useState(tab);
  if (shownTab !== tab) { setShownTab(tab); startOver(); }
  const [shownItem, setShownItem] = useState(item);
  if (shownItem !== item) { setShownItem(item); if (item) setSelectedId(item); }
  const run = async <T,>(work: () => Promise<T>) => {
    setBusy(true); setActionError('');
    try { return await work(); } catch (failure) { setActionError(message(failure)); return undefined; } finally { setBusy(false); refresh(); }
  };
  return {
    tab, query, offset, page, error: actionError || error, busy, settings, selectedId,
    selected: page?.events.find(({ id }) => id === selectedId),
    select: (id?: string) => { setActionError(''); setSelectedId(id); },
    setTab: (next: LearningTab) => { startOver(); onTabChange(next); },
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
