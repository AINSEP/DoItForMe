export const chatSearchChannel = 'difm:chat:search';
export const chatSearchLimit = 240;

export type ChatSearchHit = {
  conversationId: string;
  messageId: string;
  title: string | null;
  role: 'user' | 'assistant';
  snippet: string;
  href: string;
};

export function chatMessageLink({ conversationId, messageId }: Pick<ChatSearchHit, 'conversationId' | 'messageId'>) {
  return '#/chat?' + new URLSearchParams({ conversation: conversationId, message: messageId });
}
