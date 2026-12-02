import { z } from 'zod';

export type Risk = 'read' | 'local-reversible' | 'bulk' | 'external' | 'destructive' | 'secret';
export type Caller = { actor: 'user' | 'agent'; scope: string; turn: string; signal?: AbortSignal };
export type Inverse = () => void | Promise<void>;
type Schema = Record<string, unknown>;

export type CommandInfo = {
  id: string;
  description: string;
  inputSchema: Schema;
  outputSchema: Schema;
  risk: Risk;
  undoable: boolean;
  uiOnly?: boolean;
  background?: boolean;
};

/** The typed input, result and inverse stay together when commands enter the heterogeneous registry. */
export function defineCommand<C extends Caller>() {
  return <I extends z.ZodType, O extends z.ZodType>(spec: {
    id: string; description: string; risk: Risk;
    input: I; output: O;
    inputSchema?: Schema; outputSchema?: Schema; uiOnly?: boolean;
    apply: (input: z.output<I>, caller: C) => z.input<O> | Promise<z.input<O>>;
    inverse?: (input: z.output<I>, caller: C) => (output: z.output<O>) => Inverse;
    revision?: (input: z.output<I>, caller: C) => string;
    riskFor?: (input: z.output<I>, caller: C) => Risk;
  }): Command<C> => ({
    info: {
      id: spec.id, description: spec.description, risk: spec.risk, undoable: Boolean(spec.inverse), uiOnly: spec.uiOnly,
      inputSchema: spec.inputSchema ?? z.toJSONSchema(spec.input, { io: 'input' }),
      outputSchema: spec.outputSchema ?? z.toJSONSchema(spec.output),
    },
    prepare: (raw, caller) => {
      const input = spec.input.parse(raw);
      return {
        risk: spec.riskFor?.(input, caller) ?? spec.risk,
        revision: () => spec.revision?.(input, caller) ?? '',
        apply: async () => {
          const undo = spec.inverse?.(input, caller);
          const output = spec.output.parse(await spec.apply(input, caller));
          return { output, inverse: undo?.(output) };
        },
      };
    },
  });
}

export type Command<C extends Caller> = {
  info: CommandInfo;
  available?: () => boolean;
  prepare: (input: unknown, caller: C) => {
    approval?: () => Promise<{ description: string; payload: unknown }>;
    risk: Risk;
    revision: () => string;
    apply: () => Promise<{ output: unknown; inverse?: Inverse }>;
  };
};

export type Operation = {
  id: string; command: string; actor: Caller['actor']; scope: string; turn: string;
  risk: Risk; at: number; state: 'started' | 'applied' | 'failed' | 'undone';
};
export type Approval = {
  id: string; command: string; description: string; payload: unknown; revision: number;
  targetRevision: string;
};

type Applied = Operation & { inverse?: Inverse };

/** Serialize by key so object property order does not affect an approval. JSON payloads only. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left < right ? -1 : Number(left > right))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}';
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('Approval requires a JSON payload.');
  return encoded;
}

export class CommandRegistry<C extends Caller> {
  readonly #commands = new Map<string, Command<C>>();
  readonly #history: Applied[] = [];
  readonly #options: { newId: () => string; now: () => number; log: (entry: Operation) => void;
    approve: (proposal: Approval, caller: C) => Promise<boolean> };
  #afterApply?: (input: { id: string; input: unknown; caller: C; output: unknown }) => unknown | Promise<unknown>;
  #revision = 0;
  #writes = 0;
  #undoing = false;

  constructor(options: {
    newId: () => string; now: () => number; log: (entry: Operation) => void;
    approve: (proposal: Approval, caller: C) => Promise<boolean>;
  }) {
    this.#options = options;
  }

  register(command: Command<C>) {
    const { id } = command.info;
    if (this.#commands.has(id)) throw new Error('Duplicate command: ' + id);
    this.#commands.set(id, command);
  }

  observeResults(observer: (input: { id: string; input: unknown; caller: C; output: unknown }) => unknown | Promise<unknown>) {
    this.#afterApply = observer;
  }

  list() { return [...this.#commands.values()].filter(({ available }) => available?.() !== false).map(({ info }) => info); }
  describe(id: string) {
    const command = this.#commands.get(id);
    return command?.available?.() === false ? null : command?.info ?? null;
  }

  async invoke(id: string, raw: unknown, caller: C) {
    const command = this.#commands.get(id);
    if (!command || command.available?.() === false) throw new Error('Unknown command: ' + id);
    const { log, now, newId } = this.#options;
    const { actor, scope, turn } = caller;
    const entry: Operation = { id: newId(), command: id, actor, scope, turn, at: now(), risk: command.info.risk, state: 'started' };
    log(entry);
    try {
      if (caller.actor === 'agent' && command.info.uiOnly) throw new Error('This action requires the user.');
      const input = structuredClone(raw);
      const prepared = command.prepare(input, caller);
      entry.risk = prepared.risk;
      if (entry.risk === 'external' || entry.risk === 'destructive') {
        const details = await prepared.approval?.();
        const check = await this.#requireApproval(command.info, input, prepared.revision, caller, details);
        check();
      }
      caller.signal?.throwIfAborted();
      const { output, inverse } = await this.#apply(prepared);
      log({ ...entry, state: 'applied' });
      if (entry.risk !== 'read') {
        this.#history.push({ ...entry, state: 'applied', inverse });
        if (this.#history.length > 500) this.#history.shift();
      }
      try { return this.#afterApply ? await this.#afterApply({ id, input, caller, output }) : output; }
      catch { return output; }
    } catch (error) {
      log({ ...entry, state: 'failed' });
      throw error;
    }
  }

  async #requireApproval(info: CommandInfo, input: unknown, revisionOf: () => string, caller: C,
    details?: { description: string; payload: unknown }) {
    const payload = canonical(input);
    const revision = this.#revision;
    const targetRevision = revisionOf();
    const accepted = await this.#options.approve({
      id: this.#options.newId(), command: info.id, description: details?.description ?? info.description,
      payload: details ? JSON.parse(canonical(details.payload)) : JSON.parse(payload), revision, targetRevision,
    }, caller);
    if (!accepted) throw new Error('Command approval was declined or expired.');
    return () => {
      if (this.#writes || this.#undoing || this.#revision !== revision || revisionOf() !== targetRevision || canonical(input) !== payload) {
        throw new Error('The command changed while awaiting approval. Review a new proposal.');
      }
    };
  }

  async #apply(prepared: ReturnType<Command<C>['prepare']>) {
    if (prepared.risk === 'read') return prepared.apply();
    if (this.#undoing) throw new Error('An undo is still running.');
    this.#revision++;
    this.#writes++;
    try { return await prepared.apply(); }
    finally { this.#writes--; }
  }

  async undo(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    if (this.#writes || this.#undoing) throw new Error('Another command is still running.');
    const { log, newId, now } = this.#options;
    const { scope, actor, turn } = caller;
    const operations = this.#history.filter((item) => item.scope === scope && item.actor === actor);
    const target = operations.at(-1)?.turn;
    const result = { turn: target ?? null, undone: [] as string[], skipped: [] as { command: string; reason: string }[] };
    const entry: Operation = { id: newId(), command: 'undo', actor, scope, turn, at: now(), risk: 'local-reversible', state: 'started' };
    log(entry);
    this.#revision++;
    this.#undoing = true;
    try {
      for (const operation of operations.filter((item) => item.turn === target).reverse()) {
        if (!operation.inverse || !commandAllowed(operation.command)) {
          result.skipped.push({ command: operation.command, reason: 'No inverse is available.' });
          continue;
        }
        try {
          await operation.inverse();
          log({ ...operation, state: 'undone' });
          const index = this.#history.indexOf(operation);
          this.#history.splice(index, 1);
          result.undone.push(operation.command);
        } catch (error) {
          result.skipped.push({ command: operation.command, reason: error instanceof Error ? error.message : 'State changed.' });
        }
      }
      log({ ...entry, state: 'applied' });
      return result;
    } catch (error) {
      log({ ...entry, state: 'failed' });
      throw error;
    } finally { this.#undoing = false; }
  }
}
