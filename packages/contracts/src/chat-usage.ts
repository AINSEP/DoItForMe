/** Token and cost totals for a set of chat turns. A turn is one assistant run. */
export type ChatUsageTotals = {
  turns: number;
  /** Turns whose engine gave no token count for that turn. The token totals leave them out. */
  turnsWithoutTokens: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  /** Turns for which the engine itself reported a cost. */
  costTurns: number;
  /** The sum of engine-reported costs. Absent when no engine reported one. Not a bill. */
  costUsd?: number;
};
export type ChatUsageByEngine = ChatUsageTotals & { engine: string; model?: string };
export type ChatUsageGroup = ChatUsageTotals & { engines: ChatUsageByEngine[] };
export type ChatUsage = {
  today: ChatUsageGroup;
  sevenDays: ChatUsageGroup;
  thirtyDays: ChatUsageGroup;
  /** Chats used in the last 30 days, newest first. With a conversationId: that chat, over all time. */
  chats: (ChatUsageGroup & { conversationId: string; title: string | null })[];
  omittedChats: number;
};
