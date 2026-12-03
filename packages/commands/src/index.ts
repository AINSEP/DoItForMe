import { z } from 'zod';
import { minimalExample } from './examples.js';

export type Risk = 'read' | 'local-reversible' | 'bulk' | 'external' | 'destructive' | 'secret';
/** Assigned by the calling transport. Command input never supplies the caller. */
export type Caller = (
  { actor: 'user'; origin: 'renderer' } | { actor: 'agent'; origin: 'ai-run' }
) & { scope: string; turn: string; operationId?: string; signal?: AbortSignal };
export type Inverse = () => void | Promise<void>;
type Schema = Record<string, unknown>;

export const humanStepReasons = ['transport', 'human-signature', 'human-secret', 'os-permission', 'human-decision'] as const;
export type HumanStep = { reason: typeof humanStepReasons[number]; hint: string; assistedBy?: string };

export type CommandInfo = {
  id: string;
  description: string;
  inputSchema: Schema;
  outputSchema: Schema;
  risk: Risk;
  undoable: boolean;
  uiOnly?: boolean;
  humanStep?: HumanStep;
  example?: unknown;
  /** Commands that scheduled and paired-message runs may invoke. */
  background?: boolean;
  /** Agent-plugin capabilities whose guidance should accompany this command's result. */
  guidanceCapabilities?: readonly string[];
};

/** The typed input, result and inverse stay together when commands enter the heterogeneous registry. */
export function defineCommand<C extends Caller>() {
  return <I extends z.ZodType, O extends z.ZodType>(spec: {
    id: string; description: string; risk: Risk;
    input: I; output: O;
    inputSchema?: Schema; outputSchema?: Schema; uiOnly?: boolean; humanStep?: HumanStep; example?: z.input<I>; background?: boolean; guidanceCapabilities?: readonly string[];
    apply: (input: z.output<I>, caller: C) => z.input<O> | Promise<z.input<O>>;
    inverse?: (input: z.output<I>, caller: C) => (output: z.output<O>) => Inverse;
    revision?: (input: z.output<I>, caller: C) => string;
    approval?: (input: z.output<I>, caller: C) => ApprovalPreview;
    riskFor?: (input: z.output<I>, caller: C) => Risk;
    approvalDetails?: (input: z.output<I>, caller: C) => unknown;
    // Some commands discover the target asynchronously and enforce a persisted per-target approval.
    handlesApproval?: true;
  }): Command<C> => {
    const inputSchema = spec.inputSchema ?? z.toJSONSchema(spec.input, { io: 'input' });
    const accepts = (raw: unknown) => spec.input.safeParse(raw).success;
    if (spec.example !== undefined && !accepts(spec.example)) throw new Error(`Invalid example for ${spec.id}.`);
    return {
      info: {
        id: spec.id, description: spec.description, risk: spec.risk, undoable: Boolean(spec.inverse), uiOnly: spec.uiOnly, background: spec.background,
        ...(spec.guidanceCapabilities ? { guidanceCapabilities: spec.guidanceCapabilities } : {}),
        inputSchema,
        ...(spec.humanStep ? { humanStep: spec.humanStep } : {}),
        get example() { return spec.uiOnly ? undefined : spec.example ?? minimalExample(inputSchema, accepts); },
        outputSchema: spec.outputSchema ?? z.toJSONSchema(spec.output),
      },
      prepare: (raw, caller) => {
        const input = spec.input.parse(raw);
        return {
          risk: spec.riskFor?.(input, caller) ?? spec.risk,
          revision: () => spec.revision?.(input, caller) ?? '',
          approvalDetails: spec.approvalDetails ? () => spec.approvalDetails!(input, caller) : undefined,
          handlesApproval: spec.handlesApproval,
          ...(spec.approval ? { approval: () => spec.approval!(input, caller) } : {}),
          apply: async () => {
            const undo = spec.inverse?.(input, caller);
            const output = spec.output.parse(await spec.apply(input, caller));
            return { output, inverse: undo?.(output) };
          },
        };
      },
    };
  };
}

export type Command<C extends Caller> = {
  info: CommandInfo;
  available?: () => boolean;
  prepare: (input: unknown, caller: C) => {
    risk: Risk;
    revision: () => string;
    approvalDetails?: () => unknown;
    handlesApproval?: true;
    approval?: () => ApprovalPreview;
    /** Resolves the reviewed description and payload asynchronously, for example a priced quote. */
    quote?: () => Promise<{ description: string; payload: unknown }>;
    apply: () => Promise<{ output: unknown; inverse?: Inverse }>;
  };
};

export type Operation = {
  id: string; command: string; actor: Caller['actor']; scope: string; turn: string;
  risk: Risk; at: number; state: 'started' | 'applied' | 'failed' | 'undone';
};
export type ApprovalPreview = { title: string; detail: string; confirmLabel: string };
export type Approval = {
  id: string; command: string; description: string; payload: unknown;
  preview?: ApprovalPreview;
  risk?: Risk;
};

type ResultObserver<C> = (input: { id: string; input: unknown; caller: C; output: unknown }) => unknown;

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
  #afterApply?: ResultObserver<C>;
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

  observeResults(observer: ResultObserver<C>) {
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
      const prepared = command.prepare(input, { ...caller, operationId: entry.id });
      entry.risk = prepared.risk;
      if (caller.origin === 'ai-run' && !prepared.handlesApproval && (entry.risk === 'external' || entry.risk === 'destructive')) {
        const checkTarget = await this.#requireApproval(command.info, input, prepared, caller);
        if (command.available?.() === false) throw new Error('The command is no longer available.');
        checkTarget();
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

  async #requireApproval(info: CommandInfo, input: unknown, { revision: revisionOf, approval, approvalDetails: details, quote, risk }: ReturnType<Command<C>['prepare']>, caller: C) {
    const payload = canonical(input);
    const quoted = await quote?.();
    // A quote can discover dependencies such as the credential or source record.
    const targetRevision = revisionOf();
    const review = quoted ? canonical(quoted.payload) : details ? canonical(details()) : payload;
    const checkTarget = () => {
      if (revisionOf() !== targetRevision || canonical(input) !== payload) {
        throw new Error('The command changed while awaiting approval. Review a new proposal.');
      }
    };
    const accepted = await this.#options.approve({
      id: this.#options.newId(), command: info.id, description: quoted?.description ?? info.description,
      payload: JSON.parse(review), preview: approval?.(), risk,
    }, caller);
    if (!accepted) throw new Error('Command approval was declined or expired.');
    return checkTarget;
  }

  async #apply(prepared: ReturnType<Command<C>['prepare']>) {
    if (prepared.risk === 'read') return prepared.apply();
    if (this.#undoing) throw new Error('An undo is still running.');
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
