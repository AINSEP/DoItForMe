import type { WidgetEntry } from '@difm/contracts';

export function activeWidget(entry: WidgetEntry) {
  return entry.compatible && entry.enabled && entry.trust === 'sandbox' && !entry.requires.length && !entry.capabilities.length;
}
