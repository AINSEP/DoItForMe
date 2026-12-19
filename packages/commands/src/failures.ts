import type { CHANGED } from './freshness.js';

export type CommandRefusalCode = 'INPUT' | 'UNAVAILABLE' | 'HUMAN_REQUIRED' | 'BUSY' | typeof CHANGED;

export class CommandRefusal extends Error {
  constructor(readonly code: CommandRefusalCode, readonly reason?: string, options?: ErrorOptions) {
    super(reason ? `[${code}] ${reason}` : code, options);
  }
}

/** Who started a command, as fixed labels plus the opaque turn ID. Never the caller object or its scope. */
export type CommandCallerLabels = { actor: string; origin: string; turn?: string };
export type RunCommandOperation = <T>(id: string, work: () => Promise<T>, caller?: CommandCallerLabels) => Promise<T>;
