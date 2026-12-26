import { ChatSettingsDialog, useChatSettingsDialog, type ChatPermissionsPort, type ChatStopOnExitPort } from '@jini-ai/chat/react';
import type { ChatSettingsSection } from '@jini-ai/chat/react';
import { cliAccessKeys, cliAccessNote, cliAccessRows, type CliAccess } from '@difm/contracts';
type AgentPluginsMode = 'auto' | 'ask' | 'off';
import { chatSettingsLabel } from '../core/chat-settings-i18n.js';
import type { HistoryUi } from './PastChats.js';
import '@jini-ai/chat/react/styles/chat-settings.css';

/** The Full CLI access switches as they apply now; the host fills in the ones nobody has changed. */
export type ChatCliAccessPort = { access?: CliAccess; busy?: boolean; error?: string | null; onChange: (updates: CliAccess) => void };

/** Jini's permission list over those switches: the master switch sets all of them, a row sets its own. */
function permissionsPort(port: ChatCliAccessPort | undefined, t: (key: string) => string): ChatPermissionsPort {
  const access = port?.access ?? {};
  return {
    enabled: cliAccessKeys.every((key) => access[key] === true),
    canEdit: Boolean(port),
    busy: port?.busy,
    error: port?.error,
    unavailableReason: cliAccessNote,
    capabilities: cliAccessRows.map(({ key, label, description }) => ({ key, label: t(label), description: t(description), enabled: access[key] === true })),
    onChange: ({ key, enabled }) => port?.onChange(Object.fromEntries(cliAccessKeys.filter((name) => !key || name === key).map((name) => [name, enabled]))),
  };
}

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

export function ChatBehaviorSettings({ ui, stopOnExit, cliAccess, history, display, useSettings = useChatSettingsDialog }: {
  ui: Pick<HistoryUi, 'IconButton' | 'useT'>; stopOnExit?: ChatStopOnExitPort; cliAccess?: ChatCliAccessPort;
  display?: ChatDisplay; history: { open: boolean; toggle: () => void }; useSettings?: typeof useChatSettingsDialog;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  const { open, show, close } = useSettings({});
  if (!stopOnExit) return null;
  return <>
    <IconButton icon="settings-3-line" label={t(chatSettingsLabel)} aria-haspopup="dialog" aria-expanded={open} onClick={() => show()} />
    <ChatSettingsDialog open={open} onClose={close} t={t} stopOnExit={stopOnExit} permissions={permissionsPort(cliAccess, t)}
      displaySections={[...(display ? displayGroups(display, t) : []), { key: 'conversations', items: [
        { key: 'history', label: t('Show conversations'), checked: history.open, onSelect: history.toggle },
      ] }]} />
  </>;
}
