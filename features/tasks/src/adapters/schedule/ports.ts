import type { Caller } from '@difm/commands';
import type { ChatRetentionPort, Run } from '@difm/scheduler';
import type { WatchPost } from '@difm/contracts';
import type { DesktopSchedule, ScheduleContext, ScheduleHistory } from '@difm/contracts';

export type PublicWeb = (input: { url: string; signal: AbortSignal; maxBytes?: number; headers?: Record<string, string>;
  log: (entry: { origin: string; status?: number }) => void }) =>
  Promise<{ url: string; text: string; observedAt: string; contentType: string }>;

export interface ScheduleChat {
  pinning: {
    list(input: Record<string, never>): readonly ScheduleContext['chats'][number][] | Promise<readonly ScheduleContext['chats'][number][]>;
    setPinned(input: { id: string; pinned: boolean }): boolean | Promise<boolean>;
  };
  retention(runId: string): ChatRetentionPort;
}
type SkillHead = { key: string; name: string; plugin: string; versionId: string; version: number; archived: number };
export interface ScheduleSkills {
  head(key: string): SkillHead | undefined;
  read(head: SkillHead): string;
  list(): readonly { key: string; name: string; archived: boolean }[];
  usage: { used(input: { key: string; runId: string }): unknown };
}
/** A stored delivery as written; a row without a field reads as null. */
export type SentDelivery = { title: string | null; body: string | null; label: string | null };
export interface ScheduleDeliveryPort {
  record(input: { run: Run; schedule: DesktopSchedule; text?: string; label: string; posts?: WatchPost[] }): void;
  status(run: Run): ScheduleHistory['delivery'];
  revision(input: { id: string }): string;
  retry(input: { id: string }): void;
  /** The stored message a retry would send again. */
  preview(input: { id: string }): SentDelivery | undefined;
}
export interface ScheduleTrashPort {
  /** Host-owned SQL visibility expression for the original table. */
  live: string;
  register(input: { title: string; kind: string; changed(): void; remove(id: string): void; restore(id: string): void; beforePurge(id: string): void }): void;
  importDeleted(ids: string[]): void;
  move(id: string, caller: Caller): void;
}
