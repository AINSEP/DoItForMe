import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useState } from 'react';
import { Glyph, IconButton } from '../../../renderer/components/ShellChrome.tsx';
import type { FilesBridge, FilesRequest, ViewerTab } from '../contracts/index.ts';
import { kindIcon } from './files-model.ts';
import { errorText } from './use-files.ts';
import './viewer.css';

export function ViewerTabs({ tabs, activeKey, files }: { tabs: readonly ViewerTab[]; activeKey?: string; files: FilesBridge }) {
  const t = useT();
  const [error, setError] = useState('');
  if (!tabs.length) return null;
  const activeIndex = tabs.findIndex(({ key }) => key === activeKey);
  const active = tabs[activeIndex];
  const run = (input: FilesRequest) => {
    setError('');
    void files.request(input).catch((error: unknown) => setError(errorText(error)));
  };
  const close = (key: string) => run({ type: 'tabs-close', key, activeKey: activeKey ?? null });
  return <div className="difm-viewer-tab-bar" onKeyDown={(event) => {
    if (event.key !== 'Delete' || !(event.target instanceof HTMLElement)) return;
    const buttons = [...event.currentTarget.querySelectorAll('[role="tab"]')];
    const tab = tabs[buttons.indexOf(event.target)];
    if (tab) { event.preventDefault(); close(tab.key); }
  }}>
    <TabBar tabs={tabs.map(({ key, name, kind }) => ({ id: key, label: name, icon: <Glyph name={kindIcon(kind)} size={16} /> }))}
      activeId={activeKey ?? ''} ariaLabel={t('Open file tabs')} onChange={(key) => run({ type: 'tabs-focus', key })} />
    {active && <div className="difm-viewer-tab-actions">
      <IconButton icon="arrow-left-s-line" label={t('Move tab left')} disabled={activeIndex === 0}
        onClick={() => run({ type: 'tabs-reorder', key: active.key, before: tabs[activeIndex - 1]?.key ?? null })} />
      <IconButton icon="arrow-right-s-line" label={t('Move tab right')} disabled={activeIndex === tabs.length - 1}
        onClick={() => run({ type: 'tabs-reorder', key: active.key, before: tabs[activeIndex + 2]?.key ?? null })} />
      <IconButton icon="close-line" label={t('Close {title}', { title: active.name })} onClick={() => close(active.key)} />
    </div>}
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}
