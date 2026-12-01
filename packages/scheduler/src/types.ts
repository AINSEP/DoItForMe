export type Timing =
  | { kind: 'cron'; expression: string }
  | { kind: 'hourly'; minute: number }
  | { kind: 'daily' | 'weekdays'; time: string }
  | { kind: 'weekly'; time: string; weekday: number };

export type Job = { kind: 'model-free' | 'agent'; handler: string; input: unknown };
export type Limits = { timeMs: number; tokens: number; costMicros: number };
export type ScheduleInput = {
  name: string; timing: Timing; timezone: string; enabled: boolean; catchUp: boolean; job: Job; limits: Limits;
};
export type Schedule = ScheduleInput & {
  id: string; nextRunAt: number | null; lastRunAt: number | null; lastStatus: RunStatus | null; lastSummary: string | null;
};
export type RunStatus = 'running' | 'succeeded' | 'failed' | 'limited' | 'interrupted' | 'skipped';
export type Trigger = 'cron' | 'catch-up' | 'manual';
export type Run = {
  id: string; scheduleId: string; trigger: Trigger; slotAt: number | null; startedAt: number;
  finishedAt: number | null; status: RunStatus; summary: string; usage: Omit<Limits, 'timeMs'>;
  entries: string[];
};

export type JobContext = {
  runId: string; scheduleId: string; signal: AbortSignal; limits: Limits;
  reserve: (usage: Omit<Limits, 'timeMs'>) => void;
  check: () => void;
  record: (entry: { text: string }) => void;
};

export type RuntimePorts = {
  store: SchedulerStore; now: () => number; newId: () => string;
  after: (input: { ms: number; fire: () => void }) => () => void;
  run: (input: { job: Job; context: JobContext }) => Promise<{ summary: string }>;
  changed: () => void;
  reportError: (input: { error: unknown }) => void;
};

export interface SchedulerStore {
  atomic: <T>(input: { work: () => T }) => T;
  get: (input: { id: string }) => Schedule | undefined;
  list: () => Schedule[];
  put: (input: { schedule: Schedule }) => void;
  remove: (input: { id: string }) => void;
  due: (input: { now: number; limit: number; busy: string[] }) => Schedule[];
  history: (input: { id?: string; before?: number; limit: number }) => (Run & { cursor: number; scheduleName: string })[];
  begin: (input: { run: Run; scheduleName: string }) => void;
  running: (input: { id: string }) => boolean;
  finish: (input: { run: Run }) => void;
  append: (input: { id: string; text: string }) => void;
  recover: (input: { now: number }) => void;
}
