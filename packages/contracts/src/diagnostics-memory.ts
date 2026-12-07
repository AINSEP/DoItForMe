import { z } from 'zod';

const metrics = {
  rssBytes: z.number().int().nonnegative().nullable(),
  cpuPercent: z.number().nonnegative().nullable(),
  memoryMetric: z.enum(['physical-footprint', 'private-working-set', 'committed', 'rss', 'mixed-rss', 'mixed']).nullable(),
  memoryWarning: z.boolean(),
  cpuWarning: z.boolean(),
};
const roles = ['main', 'renderer', 'gpu', 'app-helper', 'browser-host', 'agent-engine', 'child'] as const;
const processRow = z.strictObject({
  ...metrics, pid: z.number().int().positive(), name: z.string(),
  role: z.enum(roles),
});
export const memorySnapshot = z.strictObject({
  ...metrics,
  pollIntervalMs: z.number().int().positive(),
  groups: z.array(z.strictObject({
    id: z.enum(['app', 'children']),
    metrics: z.strictObject(metrics),
    processes: z.array(processRow),
  })),
});
export type MemorySnapshot = z.infer<typeof memorySnapshot>;
export type MemoryReading = Pick<MemorySnapshot, keyof typeof metrics>;
export type MemoryProcess = z.infer<typeof processRow>;
