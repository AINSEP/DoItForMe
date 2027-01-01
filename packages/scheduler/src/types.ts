export type Timing =
  | { kind: 'once'; at: number }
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
  runId: string; scheduleId: string; trigger?: Trigger; signal: AbortSignal; limits: Limits;
  reserve: (usage: Omit<Limits, 'timeMs'>) => void;
  check: () => void;
  record: (entry: { text: string }) => void;
};

export type JobResult = { summary: string; deliveryText?: string; deliveryPosts?: { title: string; url?: string }[]; commit?: () => void };

export type RuntimePorts = {
  store: SchedulerStore; now: () => number; newId: () => string;
  after: (input: { ms: number; fire: () => void }) => () => void;
  run: (input: { job: Job; context: JobContext }) => Promise<JobResult>;
  settle?: (input: { run: Run; schedule: Schedule; result: JobResult | undefined }) => void;
  observeRun?: (input: { run: Run; handler: string }) => void;
  changed: () => void;
  reportError: (input: { error: unknown; runId?: string }) => void;
};

export interface SchedulerStore {
  atomic: <T>(input: { work: () => T }) => T;
  get: (input: { id: string }) => Schedule | undefined;
  list: () => Schedule[];
  put: (input: { schedule: Schedule }) => void;
  remove: (input: { id: string }) => void;
  due: (input: { now: number; limit: number; busy: string[] }) => Schedule[];
  history: (input: { id?: string; before?: number; limit: number }) => (Run & { cursor: number; scheduleName: string })[];
  claimSlot: (input: { scheduleId: string; slotAt: number }) => boolean;
  begin: (input: { run: Run; scheduleName: string }) => void;
  running: (input: { id: string }) => boolean;
  finish: (input: { run: Run }) => void;
  append: (input: { id: string; text: string }) => void;
  recover: (input: { now: number }) => void;
}
