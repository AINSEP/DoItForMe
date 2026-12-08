import { buildTranscript, redactUserHistory, type ChatMessage } from '@jini-ai/chat';
import { redactChatCredentials } from '@difm/contracts';

export function renderTurnHistory(history: readonly ChatMessage[]) {
  return buildTranscript({ history: redactUserHistory({ history }, { redactUserText: redactChatCredentials }) }, { maxMessageChars: 2000 });
}
