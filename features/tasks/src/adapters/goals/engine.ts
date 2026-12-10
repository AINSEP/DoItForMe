import { createContinuations } from './engine-chat.ts';
import { createKit, createViews } from './engine-kit.ts';
import { createLifecycle } from './engine-life.ts';
import { createRunner } from './engine-run.ts';
import type { EnginePorts } from './engine-types.ts';

export { GoalRefusal, type EnginePorts, type PendingKind } from './engine-types.ts';

export function createGoalEngine(ports: EnginePorts) {
  const kit = createKit(ports);
  const views = createViews(kit);
  const runner = createRunner(kit, views, ports.checks);
  return { ...views, ...createLifecycle(kit, views, runner), ...createContinuations(kit, runner), evaluate: runner.evaluate, check: runner.check };
}
export type GoalEngine = ReturnType<typeof createGoalEngine>;
