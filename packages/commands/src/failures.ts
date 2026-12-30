import type { CHANGED } from './freshness.js';

export type CommandRefusalCode = 'INPUT' | 'UNAVAILABLE' | 'HUMAN_REQUIRED' | 'BUSY' | typeof CHANGED;

/** A deliberate refusal that can be reported when establishing whether a command is reviewable. */
export class CommandPreflightRefusal extends Error {}

export class CommandRefusal extends CommandPreflightRefusal {
  constructor(readonly code: CommandRefusalCode, readonly reason?: string, options?: ErrorOptions) {
    super(reason ? `[${code}] ${reason}` : code, options);
  }
}

/** Who started a command, as fixed labels plus the opaque turn ID. Never the caller object or its scope. */
export type CommandCallerLabels = { actor: string; origin: string; turn?: string };
/** `signal` is the caller's own, so the host can tell a person leaving from the command failing. */
export type RunCommandOperation = <T>(id: string, work: () => Promise<T>, caller?: CommandCallerLabels, signal?: AbortSignal) => Promise<T>;
