import type { AgentSelection, ConversationBridge, DesktopAgentSummary } from '@difm/contracts';

export type InventoryActions = {
  listAgents: () => Promise<DesktopAgentSummary[]>;
  rescanAgents: () => Promise<DesktopAgentSummary[]>;
  onAgentsChanged?: (input: { listener: (agents: DesktopAgentSummary[]) => void }) => () => void;
};
export type SelectionActions = {
  read: () => Promise<AgentSelection | null>;
  save: (input: AgentSelection) => Promise<void>;
  onChanged?: (input: { listener: () => void }) => () => void;
};
export type SessionHistory = Pick<ConversationBridge, 'list' | 'load' | 'onChanged'> & {
  start: ConversationBridge['create'];
  changeTitle: ConversationBridge['rename'];
  moveToTrash?: ConversationBridge['remove'];
};
export type RedactDraft = (text: string) => Promise<string>;
