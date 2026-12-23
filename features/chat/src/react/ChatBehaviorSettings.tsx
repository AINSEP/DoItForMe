import { ChatSettingsDialog, useChatSettingsDialog, type ChatPermissionsPort, type ChatStopOnExitPort } from '@jini-ai/chat/react';
import { chatSettingsLabel } from '../core/chat-settings-i18n.js';
import type { HistoryUi } from './PastChats.js';
import '@jini-ai/chat/react/styles/chat-settings.css';

const permissions: ChatPermissionsPort = {
  enabled: false,
  canEdit: false,
  capabilities: [],
  onChange() {},
};

export function ChatBehaviorSettings({ ui, stopOnExit, history, useSettings = useChatSettingsDialog }: {
  ui: Pick<HistoryUi, 'IconButton' | 'useT'>; stopOnExit?: ChatStopOnExitPort;
  history: { open: boolean; toggle: () => void }; useSettings?: typeof useChatSettingsDialog;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  const { open, show, close } = useSettings({});
  if (!stopOnExit) return null;
  return <>
    <IconButton icon="settings-3-line" label={t(chatSettingsLabel)} aria-haspopup="dialog" aria-expanded={open} onClick={() => show()} />
    <ChatSettingsDialog open={open} onClose={close} t={t} stopOnExit={stopOnExit} permissions={permissions}
      displaySections={[{ key: 'conversations', items: [
        { key: 'history', label: t('Show conversations'), checked: history.open, onSelect: history.toggle },
      ] }]} />
  </>;
}
