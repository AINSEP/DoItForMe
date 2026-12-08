export type CommandRefusalCode = 'INPUT' | 'UNAVAILABLE' | 'HUMAN_REQUIRED' | 'BUSY' | 'CHANGED';

export class CommandRefusal extends Error {
  constructor(readonly code: CommandRefusalCode) {
    super(code);
  }
}

export type RunCommandOperation = <T>(id: string, work: () => Promise<T>) => Promise<T>;
