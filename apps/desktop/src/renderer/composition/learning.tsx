import { lazy, useMemo } from 'react';
import { useT } from '@jini-ai/ui';
import { loadLearningPage, useLearningView, type LearningCommands, type LearningUi } from '@difm/learning/react';
import type { MemoryBridge } from '@difm/contracts';
import { invoke } from '../bridge.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { useFormats } from '../i18n/index.ts';
import { usePageHash } from '../shared/page-hash.ts';

const Learning = lazy(loadLearningPage);

/** The page calls the same registry commands the assistant calls. */
const commandsFor = ({ onChanged }: { onChanged: MemoryBridge['onChanged'] }): LearningCommands => ({
  feed: (input) => invoke('learning.feed', input),
  undo: (input) => invoke('learning.undo', input),
  undoGroup: (input) => invoke('learning.undo_group', input),
  edit: (input) => invoke('learning.edit', input),
  decide: (input) => invoke('learning.decide', input),
  settings: () => invoke('learning.settings.get', {}),
  saveSettings: (input) => invoke('learning.settings.set', input),
  onChanged: (listener) => onChanged({ listener }),
});

export function LearningPage({ memory }: { memory?: MemoryBridge }) {
  const t = useT();
  const targetKey = new URLSearchParams(usePageHash().split('?')[1] ?? '').get('target') ?? undefined;
  const commands = useMemo(() => memory && commandsFor({ onChanged: memory.onChanged }), [memory]);
  const ui = useMemo<LearningUi | undefined>(() => commands && {
    useT, useFormats, IconButton, EmptyState, PageHeading,
    useLearningView: () => useLearningView({ commands, targetKey }),
    openPage: (page) => { window.location.hash = '#/' + page; },
  }, [commands, targetKey]);
  if (!ui) return <div className="difm-card"><EmptyState title={t('Open Do It For Me in Electron to see what the assistant learned')} /></div>;
  return <Learning key={targetKey ?? ''} ui={ui} />;
}
