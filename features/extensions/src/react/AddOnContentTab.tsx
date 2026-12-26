import type { AddOnContentTab } from '@difm/contracts';
import { Icon } from '@jini-ai/ui';
import type { ExtensionUi } from './ui.ts';

export function contentTabs(ui: ExtensionUi, entries: readonly AddOnContentTab[]) {
  const icons = { sliders: <Icon name="sliders" size={14} />, code: <ui.Glyph name="code-s-slash-line" /> };
  return entries.map(({ id, label, icon, tag }) => ({ id, label, tag, icon: icon && icons[icon] }));
}

export function AddOnTabContent({ ui, entry }: { ui: ExtensionUi; entry: AddOnContentTab }) {
  const t = ui.useT();
  return <div className="difm-card"><ui.EmptyState title={t(entry.title)} hint={entry.hint && t(entry.hint)} /></div>;
}
