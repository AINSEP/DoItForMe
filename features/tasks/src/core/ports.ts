import type { PluginCatalogs, ScheduleRecipe, BrowserAccess, AgentSelection, ChatRunControl, SourceRef, ChatScopeReader } from '@difm/contracts';
import type { Claim } from './types.ts';

export type ReadActionSource = (input: { source: SourceRef; page: number | null }) =>
  Promise<{ title: string; text: string; pageCount?: number | null; timed?: boolean }>;
export type ActionScopeLookup = ChatScopeReader<{ libraryChatId?: string }>;

export interface TaskChatRun {
  isAgentInstalled(input: { id: string }): boolean;
  host: {
    startTurn(input: { prompt: string; agentId: string }, options: Pick<AgentSelection, 'model' | 'reasoning'> & {
      scope: { externalWritesAllowed: false; task: Claim; browserAccess: BrowserAccess };
    }): Promise<ChatRunControl>;
    lifecycle: {
      cancel(input: ChatRunControl & { reason: string }): Promise<unknown>;
      waitForTerminal(input: ChatRunControl, options: { signal: AbortSignal }): Promise<{ state: string }>;
    };
  };
}

export type TrackerContribution = {
  typeId: string; server: string; tool: string; identityFields: readonly string[];
  scopeField?: string; referenceField?: string;
};
export type FeedContribution = { server: string; tool: string; label: string; origin: string };
export type FeedFallback = {
  source: string; fallbacks: readonly string[];
  json?: { url: string; rows: readonly string[]; id: readonly string[]; title: readonly string[]; link: readonly string[]; summary?: readonly string[] };
};
export type ScheduleUpgrade = {
  handler: string; sourceField: string; urlTemplate: string; reader: string;
  seen: { table: string; scheduleColumn: string; sourceColumn: string; keyColumn: string };
};
type TaskPlugin = {
  id: string; name: string; version?: string; i18n?: PluginCatalogs; bundled?: boolean; enabled: boolean;
  contributions?: {
    tracker?: TrackerContribution;
    feeds?: Record<string, FeedContribution>;
    scheduleRecipes?: readonly ScheduleRecipe[];
    feedFallbacks?: readonly FeedFallback[];
    scheduleUpgrade?: ScheduleUpgrade;
  };
};
export interface TaskPlugins {
  list(): readonly TaskPlugin[];
  get(input: { id: string }): TaskPlugin & { digest?: string; skills: readonly { name: string; file: string }[] };
  enablementRevision?(input: { id: string }): number | undefined;
  enabled(input: { id: string }): boolean;
  effectiveFile(input: { id: string; file: string; runId?: string }): Promise<string>;
}
export type TaskPluginCall = (input: {
  id: string; server: string; tool: string; args: Record<string, unknown>; signal: AbortSignal; maxResultChars: number;
}) => Promise<unknown>;
