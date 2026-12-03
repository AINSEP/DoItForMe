import { useT } from '@jini-ai/ui';
import { TabStrip, type TabStripDropEdge } from '@jini-ai/ui/tab-strip';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import type { FilesBridge, FilesRequest, ViewerTab } from '../contracts/index.ts';
import { kindIcon } from './files-model.ts';
import { errorText } from './use-files.ts';
import './viewer.css';

/** The key the moved tab should sit before after a drop on `target`, or null for the end of the strip. */
export function reorderBefore(tabs: readonly ViewerTab[], source: string, target: string, edge: TabStripDropEdge) {
  const rest = tabs.filter(({ key }) => key !== source);
  const index = rest.findIndex(({ key }) => key === target);
  if (index < 0) return null;
  return (edge === 'before' ? rest[index] : rest[index + 1])?.key ?? null;
}

type TabKeyCommand = { type: 'focus'; index: number } | { type: 'close'; key: string } | { type: 'reorder'; key: string; before: string | null };

const arrowSteps: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

function moveCommand(tabs: readonly ViewerTab[], index: number, step: number): TabKeyCommand | undefined {
  const tab = tabs[index]!;
  if (!tabs[index + step]) return undefined;
  return { type: 'reorder', key: tab.key, before: step < 0 ? tabs[index - 1]!.key : tabs[index + 2]?.key ?? null };
}

/** Keyboard on a focused tab: Delete closes, arrows move focus, Alt+Shift+arrows move the tab. */
function tabKeyCommand(event: KeyboardEvent, tabs: readonly ViewerTab[], index: number): TabKeyCommand | undefined {
  const tab = tabs[index];
  if (!tab) return undefined;
  if (event.key === 'Delete' || event.key === 'Backspace') return { type: 'close', key: tab.key };
  const step = arrowSteps[event.key];
  if (!step) return undefined;
  if (event.altKey && event.shiftKey) return moveCommand(tabs, index, step);
  return { type: 'focus', index: (index + step + tabs.length) % tabs.length };
}

/** Browser-style viewer tabs: click to switch, × or Delete to close, drag or Alt+Shift+Arrow to reorder. */
export function ViewerTabs({ tabs, activeKey, files }: { tabs: readonly ViewerTab[]; activeKey?: string; files: FilesBridge }) {
  const t = useT();
  const [error, setError] = useState('');
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { bar.current?.querySelector('.jini-tab-strip-item.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [activeKey, tabs.length]);
  if (!tabs.length) return null;
  const run = (input: FilesRequest) => {
    setError('');
    void files.request(input).catch((failure: unknown) => setError(errorText(failure)));
  };
  const close = (key: string) => run({ type: 'tabs-close', key, activeKey: activeKey ?? null });
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
    const index = event.target instanceof HTMLElement ? items.indexOf(event.target) : -1;
    const command = tabKeyCommand(event, tabs, index);
    if (!command) return;
    event.preventDefault();
    if (command.type === 'focus') items[command.index]?.focus();
    else if (command.type === 'close') close(command.key);
    else run({ type: 'tabs-reorder', key: command.key, before: command.before });
  };
  return <div ref={bar} className="difm-viewer-tab-bar" onKeyDown={keyDown}>
    <TabStrip ariaLabel={t('Open file tabs')} activeTabId={activeKey ?? null} className="difm-viewer-tabs"
      tabs={tabs.map(({ key, name, kind }) => ({ id: key, title: name, content: <><Glyph name={kindIcon(kind)} size={16} /><span>{name}</span></> }))}
      closeLabel={t('Close tab')} closeIcon={<Glyph name="close-line" size={14} />}
      onActivate={(key) => run({ type: 'tabs-focus', key })} onClose={close}
      onReorder={(source, target, edge) => run({ type: 'tabs-reorder', key: source, before: reorderBefore(tabs, source, target, edge) })} />
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}
