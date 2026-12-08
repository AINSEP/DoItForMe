import { useI18n, useT } from '@jini-ai/ui';
import { DockPastChats as Dock, PastChats as History, type PastChatsProps as HistoryProps, type HistoryUi } from '@difm/chat/react';
import { IconButton } from '../shared/IconButton.tsx';

const ui: HistoryUi = { useT, useI18n, IconButton, confirm: (message) => window.confirm(message) };
export type PastChatsProps = Omit<HistoryProps, 'ui'>;
export function PastChats(props: PastChatsProps) {
  return <History {...props} ui={ui} />;
}
export function DockPastChats(props: Omit<Parameters<typeof Dock>[0], 'ui'>) {
  return <Dock {...props} ui={ui} />;
}
