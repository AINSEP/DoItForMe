import { useEffect, useRef, type ReactNode } from 'react';
import { RemixIcon as Glyph, useT } from '@jini-ai/ui';
import { TabStrip } from '@jini-ai/ui/tab-strip';
import { kindIcon } from './files-model.js';
import type { useFileTabs } from './use-file-tabs.js';

export type WorkspaceTab = 'folders' | 'add' | 'viewer';

function TabLabel({ icon, children }: { icon: string; children: string }) {
  return <><Glyph name={icon} size={16} /><span className="difm-file-tab-name">{children}</span></>;
}

/** Folders, Add and every open file share one row. The files scroll sideways instead of wrapping. */
export function FileTabs({ useTHook = useT, tab, model, choose, tools }: {
  tab: WorkspaceTab; model: ReturnType<typeof useFileTabs>; choose: (tab: 'folders' | 'add') => void; tools: ReactNode;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  const row = useRef<HTMLDivElement>(null);
  const { tabs, activeKey, show, close, reorder } = model;
  const count = tabs.length;
  useEffect(() => {
    const reveal = () => row.current?.querySelector('.difm-file-tabs .is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    reveal();
    // The strip narrows when the assistant opens or the window shrinks; keep the shown file's tab in view.
    const strip = row.current?.querySelector('.difm-file-tabs');
    if (!strip || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [activeKey, count, tab]);
  return <div className="difm-folders-tabs" ref={row}>
    <TabStrip className="difm-workspace-tabs" ariaLabel={t('Folders workspace')} activeTabId={tab} onReorder={() => undefined}
      onActivate={(id) => choose(id === 'add' ? 'add' : 'folders')} tabs={[
        { id: 'folders', title: t('Folders'), content: <TabLabel icon="folder-3-line">{t('Folders')}</TabLabel>, closable: false, draggable: false },
        { id: 'add', title: t('Add'), content: <TabLabel icon="add-line">{t('Add')}</TabLabel>, closable: false, draggable: false },
      ]} />
    {count > 0 && <TabStrip className="difm-file-tabs" ariaLabel={t('Open files')} activeTabId={tab === 'viewer' ? activeKey ?? '' : ''}
      closeLabel={t('Close tab')} closeIcon={<Glyph name="close-line" size={14} />} onActivate={show} onClose={close} onReorder={reorder}
      tabs={tabs.map(({ key, name, kind }) => ({ id: key, title: name, content: <TabLabel icon={kindIcon(kind)}>{name}</TabLabel> }))} />}
    {tools}
  </div>;
}
