import { createChatTransport as createTransport } from '@difm/chat/react';
import { bindChatDelivery } from './bridge.ts';
import { answerLiveDocument } from './live-document.ts';
import type { ChatBridge } from '../contracts/bridge.ts';

export function createChatTransport({ bridge, ...input }: Omit<Parameters<typeof createTransport>[0], 'bridge' | 'answer'> & { bridge: ChatBridge }) {
  return createTransport({ ...input, bridge: bindChatDelivery(bridge), answer: (operation) => answerLiveDocument({ ...operation, bridge }) });
}
