import type { ComponentType, ComponentPropsWithRef, ReactNode } from 'react';
import type { I18nContextValue } from '@jini-ai/ui';
import type { ConversationBridge } from '@difm/contracts';
import type { useMemoryView } from './memory-view.js';
export type MemoryChats = readonly { id: string; title: string | null }[];

export interface MemoryUi {
  useT: () => I18nContextValue['t'];
  kindControl: (label: string) => Record<string, string>;
  useFormats: () => { t: I18nContextValue['t']; date: (value: number | Date, options?: Intl.DateTimeFormatOptions) => string };
  useMemoryView: (input: Pick<Parameters<typeof useMemoryView>[0], 'bridge'>) => ReturnType<typeof useMemoryView>;
  useChatTitles: (history?: ConversationBridge) => MemoryChats;
  PageHeading: ComponentType<{ title: string; description?: string; showCaption?: boolean; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string }>;
  IconButton: ComponentType<ComponentPropsWithRef<'button'> & { label: string; icon: string }>;
}
