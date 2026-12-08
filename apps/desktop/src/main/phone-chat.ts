import { bindPhoneChat as bindPhone } from './composition/bridges/chat-adapters.ts';
import { usesScopedChatMcp } from './desktop-agent-turn-policy.ts';

export const bindPhoneChat = (ports: Omit<Parameters<typeof bindPhone>[0], 'usesScopedChatMcp'>) =>
  bindPhone({ ...ports, usesScopedChatMcp });
