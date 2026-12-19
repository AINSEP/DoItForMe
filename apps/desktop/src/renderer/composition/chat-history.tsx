import { useI18n, useT } from '@jini-ai/ui';
import { ConfirmDialog } from '@jini-ai/ui-kit/react';
import { DockPastChats as Dock, PastChats as History, type PastChatsProps as HistoryProps, type HistoryUi } from '@difm/chat/react';
import { IconButton } from '../shared/IconButton.tsx';

const ui: HistoryUi = { useT, useI18n, IconButton, ConfirmDialog };
export type PastChatsProps = Omit<HistoryProps, 'ui'>;
export function PastChats(props: PastChatsProps) {
  return <History {...props} ui={ui} />;
}
export function DockPastChats(props: Omit<Parameters<typeof Dock>[0], 'ui'>) {
  return <Dock {...props} ui={ui} />;
}
