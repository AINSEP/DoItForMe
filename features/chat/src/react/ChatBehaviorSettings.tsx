import { ChatSettingsDialog, useChatSettingsDialog, type ChatPermissionsPort, type ChatStopOnExitPort } from '@jini-ai/chat/react';
import type { ChatSettingsSection } from '@jini-ai/chat/react';
type AgentPluginsMode = 'auto' | 'ask' | 'off';
import { chatSettingsLabel } from '../core/chat-settings-i18n.js';
import type { HistoryUi } from './PastChats.js';
import '@jini-ai/chat/react/styles/chat-settings.css';

const permissions: ChatPermissionsPort = {
  enabled: false,
  canEdit: false,
  unavailableReason: 'Full CLI access cannot be changed in this app yet.',
  capabilities: [],
  onChange() {},
};

type DisplayChoices = {
  chatDoneLine?: boolean;
  chatThinking?: boolean;
  chatToolCalls?: 'show' | 'collapsed' | 'hidden';
  agentPlugins?: AgentPluginsMode;
};

export type ChatDisplay = DisplayChoices & { save: (updates: DisplayChoices) => void };

const toolCallChoices = { show: 'Show', collapsed: 'Collapsed', hidden: 'Hidden' } as const;
const pluginChoices = { auto: 'Auto', ask: 'Ask first', off: 'Off' } as const;

function displayGroups(display: ChatDisplay, t: (key: string) => string): ChatSettingsSection[] {
  return [
    { key: 'tools', label: t('Tool call display'), items: (Object.keys(toolCallChoices) as (keyof typeof toolCallChoices)[]).map((key) => ({
      key, role: 'menuitemradio', label: t(toolCallChoices[key]), checked: key === (display.chatToolCalls ?? 'collapsed'),
      onSelect: () => display.save({ chatToolCalls: key }),
    })) },
    { key: 'reply', items: [
      { key: 'done', label: t('Show reply summary'), checked: display.chatDoneLine !== false,
        onSelect: () => display.save({ chatDoneLine: display.chatDoneLine === false }) },
      { key: 'thinking', label: t('Show thinking'), checked: display.chatThinking !== false,
        onSelect: () => display.save({ chatThinking: display.chatThinking === false }) },
    ] },
    { key: 'plugins', label: t('Agent Plugins'), items: (Object.keys(pluginChoices) as (keyof typeof pluginChoices)[]).map((key) => ({
      key, role: 'menuitemradio', label: t(pluginChoices[key]), checked: key === (display.agentPlugins ?? 'auto'),
      onSelect: () => display.save({ agentPlugins: key }),
    })) },
  ];
}

export function ChatBehaviorSettings({ ui, stopOnExit, history, display, useSettings = useChatSettingsDialog }: {
  ui: Pick<HistoryUi, 'IconButton' | 'useT'>; stopOnExit?: ChatStopOnExitPort;
  display?: ChatDisplay; history: { open: boolean; toggle: () => void }; useSettings?: typeof useChatSettingsDialog;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  const { open, show, close } = useSettings({});
  if (!stopOnExit) return null;
  return <>
    <IconButton icon="settings-3-line" label={t(chatSettingsLabel)} aria-haspopup="dialog" aria-expanded={open} onClick={() => show()} />
    <ChatSettingsDialog open={open} onClose={close} t={t} stopOnExit={stopOnExit} permissions={permissions}
      displaySections={[...(display ? displayGroups(display, t) : []), { key: 'conversations', items: [
        { key: 'history', label: t('Show conversations'), checked: history.open, onSelect: history.toggle },
      ] }]} />
  </>;
}
