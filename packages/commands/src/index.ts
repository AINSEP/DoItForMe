import { z } from 'zod';
import { CommandRefusal, type RunCommandOperation } from './failures.js';
export { CommandRefusal, type CommandCallerLabels, type CommandRefusalCode, type RunCommandOperation } from './failures.js';
import { minimalExample } from './examples.js';
export { jsonResult, jsonOutput, withCommandUndo, recordedInverse } from './output.js';

export type Risk = 'read' | 'local-reversible' | 'bulk' | 'external' | 'destructive' | 'secret';
/** Assigned by the calling transport. Command input never supplies the caller. */
export type Caller = (
  { actor: 'user'; origin: 'renderer' } | { actor: 'agent'; origin: 'ai-run' }
) & { scope: string; turn: string; operationId?: string; signal?: AbortSignal };
import type { Inverse } from './output.js';
export type { Inverse } from './output.js';
type BrowserAccess = 'read-only' | 'full' | 'none';
type Schema = Record<string, unknown>;

export const humanStepReasons = ['transport', 'human-signature', 'human-secret', 'os-permission', 'human-decision'] as const;
export type HumanStep = { reason: typeof humanStepReasons[number]; hint: string; assistedBy?: string };

export type ApprovalCopy = { title: string; summary: string; actionVerb: string };

export type CommandInfo = {
  approvalCopy?: ApprovalCopy;
  id: string;
  description: string;
  inputSchema: Schema;
  outputSchema: Schema;
  risk: Risk;
  undoable: boolean;
  uiOnly?: boolean;
  humanStep?: HumanStep;
  example?: unknown;
  /** Authored before binding, never the synthesized UI fallback. */
  inputExample?: unknown;
  surfaceInput?: z.ZodType | Schema;
  usageNotes?: string;
  /** Require registry approval for an agent-initiated call at any risk. */
  agentNeedsPerson?: true;
  /** Commands that scheduled and paired-message runs may invoke. */
  background?: boolean;
  /** Agent-plugin capabilities whose guidance should accompany this command's result. */
  guidanceCapabilities?: readonly string[];
};

function parseInput<I extends z.ZodType>(schema: I, raw: unknown): z.output<I> {
  const checked = schema.safeParse(raw);
  if (!checked.success) throw new CommandRefusal('INPUT', formatInputIssues(checked.error, schema));
  return checked.data;
}

// Zod words an extra field as `Unrecognized key: "x"`, which the shared redactor reads as a labeled secret,
// so the model saw `[REDACTED:labeled_secret]` instead of the field it got wrong. Name the field and the allowed ones.
function issueText(issue: z.core.$ZodIssue, allowed: string[]) {
  if (issue.code !== 'unrecognized_keys') return issue.message;
  const fields = allowed.length ? ` Allowed fields: ${allowed.join(', ')}.` : '';
  return `unknown field ${issue.keys.join(', ')}.${fields}`;
}

type SchemaNode = { shape?: Record<PropertyKey, unknown>; unwrap?: () => unknown } | undefined;
const unwrapped = (node: unknown) => {
  let current = node as SchemaNode;
  for (let depth = 0; current && !current.shape && typeof current.unwrap === 'function' && depth < 4; depth += 1) current = current.unwrap() as SchemaNode;
  return current;
};

function objectFields(schema: z.ZodType | undefined, path: PropertyKey[]) {
  let node: unknown = schema;
  for (const part of path) node = unwrapped(node)?.shape?.[part];
  const shape = unwrapped(node)?.shape;
  return shape && typeof shape === 'object' ? Object.keys(shape).slice(0, 20) : [];
}

export function formatInputIssues(error: z.ZodError, schema?: z.ZodType) {
  return error.issues.slice(0, 8).map((issue) =>
    `${issue.path.map(String).join('.') || 'input'}: ${issueText(issue, objectFields(schema, issue.path))}`).join(' | ');
}

class InvalidCommandOutput extends Error {}

function parseOutput<O extends z.ZodType>(schema: O, raw: unknown): z.output<O> {
  const output = schema.safeParse(raw);
  if (!output.success) throw new InvalidCommandOutput('The command returned an invalid result.', { cause: output.error });
  return output.data;
}

function modelInputExample({ uiOnly, example }: { uiOnly?: boolean; example?: unknown }) {
  return !uiOnly && example !== undefined ? { inputExample: example } : {};
}

type ApprovalDelegation<C extends Caller> = true | ((caller: C) => boolean);

type StatelessFreshness = { freshness: 'stateless'; freshnessReason: string };
type Freshness<I, C> = { revision?: (input: I, caller: C) => string | Promise<string>; freshness?: never; freshnessReason?: never }
  | (StatelessFreshness & { revision?: never });
type SerializeCommand = <T>(run: () => Promise<T>) => Promise<T>;

type CommandSpec<C extends Caller, I extends z.ZodType, O extends z.ZodType> = {
  id: string; description: string; risk: Risk;
  input: I; output: O;
  inputSchema?: Schema; outputSchema?: Schema; usageNotes?: string; uiOnly?: boolean; humanStep?: HumanStep; example?: z.input<I>; background?: boolean; guidanceCapabilities?: readonly string[];
  apply: (input: z.output<I>, caller: C) => z.input<O> | Promise<z.input<O>>;
  inverse?: (input: z.output<I>, caller: C) => (output: z.output<O>, raw: z.input<O>) => Inverse | undefined;
  serialize?: SerializeCommand;
  approvalCopy?: ApprovalCopy;
  approval?: (input: z.output<I>, caller: C) => ApprovalPreview | Promise<ApprovalPreview>;
  selectBrowserAccess?: (input: z.output<I>, access: BrowserAccess, caller: C) => z.output<I>;
  riskFor?: (input: z.output<I>, caller: C) => Risk;
  approvalDetails?: (input: z.output<I>, caller: C) => unknown;
  /** Explicit outbound consent for a renderer-initiated upload. */
  requiresRendererApproval?: true; oncePerAgentTurn?: true;
  /** A person must confirm when the AI calls this, whatever its risk. The person's own click needs no card. */
  agentNeedsPerson?: true | ((input: z.output<I>) => boolean);
  handlesApproval?: ApprovalDelegation<C>;
} & Freshness<z.output<I>, C>;

function prepareCommand<C extends Caller, I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>, raw: unknown, caller: C): ReturnType<Command<C>['prepare']> {
  let input = parseInput(spec.input, raw);
  return {
    risk: spec.riskFor?.(input, caller) ?? spec.risk,
    revision: spec.revision && (() => spec.revision!(input, caller)),
    freshnessReason: spec.freshness === 'stateless' ? spec.freshnessReason : undefined,
    serialize: spec.serialize,
    approvalDetails: spec.approvalDetails ? () => spec.approvalDetails!(input, caller) : undefined,
    selectBrowserAccess: spec.selectBrowserAccess ? (value) => { input = parseInput(spec.input, spec.selectBrowserAccess!(input, value, caller)); } : undefined,
    needsApprovalForInput: typeof spec.agentNeedsPerson === 'function' && spec.agentNeedsPerson(input),
    requiresRendererApproval: spec.requiresRendererApproval,
    ...(spec.approval ? { approval: () => spec.approval!(input, caller) } : {}),
    apply: async () => {
      const undo = spec.inverse?.(input, caller);
      const raw = await spec.apply(input, caller);
      const output = parseOutput(spec.output, raw);
      return { output, inverse: undo?.(output, raw) };
    },
  };
}

function approvalMetadata<C extends Caller, I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>) {
  if (typeof spec.agentNeedsPerson === 'function' && spec.handlesApproval) {
    throw new Error(`Command ${spec.id} cannot combine agentNeedsPerson with handlesApproval.`);
  }
  return spec.agentNeedsPerson === true ? { agentNeedsPerson: true as const } : {};
}

/** The typed input, result and inverse stay together when commands enter the heterogeneous registry. */
export function defineCommand<C extends Caller>() {
  return <I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>): Command<C> => {
    const inputSchema = spec.inputSchema ?? z.toJSONSchema(spec.input, { io: 'input' });
    const inputIssues = (raw: unknown) => spec.input.safeParse(raw).error;
    if (spec.example !== undefined && inputIssues(spec.example)) throw new Error(`Invalid example for ${spec.id}.`);
    return {
      info: {
        id: spec.id, description: spec.description, risk: spec.risk, undoable: Boolean(spec.inverse), uiOnly: spec.uiOnly, background: spec.background,
        ...(spec.guidanceCapabilities ? { guidanceCapabilities: spec.guidanceCapabilities } : {}),
        inputSchema, surfaceInput: spec.inputSchema ?? spec.input, usageNotes: spec.usageNotes, ...modelInputExample(spec),
        ...approvalMetadata(spec),
        ...(spec.approvalCopy ? { approvalCopy: spec.approvalCopy } : {}),
        ...(spec.humanStep ? { humanStep: spec.humanStep } : {}),
        get example() { return spec.uiOnly ? undefined : spec.example ?? minimalExample(inputSchema, (raw) => !inputIssues(raw)); },
        outputSchema: spec.outputSchema ?? z.toJSONSchema(spec.output),
      },
      inputIssues, oncePerAgentTurn: spec.oncePerAgentTurn, handlesApproval: spec.handlesApproval,
      prepare: (raw, caller) => prepareCommand(spec, raw, caller),
    };
  };
}

export type Command<C extends Caller> = {
  info: CommandInfo;
  available?: () => boolean;
  oncePerAgentTurn?: true;
  // Some commands discover the target asynchronously and enforce a persisted per-target approval.
  handlesApproval?: ApprovalDelegation<C>;
  inputIssues?: (raw: unknown) => z.ZodError | undefined;
  prepare: (input: unknown, caller: C) => {
    risk: Risk;
    revision?: () => string | Promise<string>;
    freshnessReason?: string;
    serialize?: SerializeCommand;
    approvalDetails?: () => unknown;
    selectBrowserAccess?: (value: BrowserAccess) => void;
    needsApprovalForInput?: boolean;
    requiresRendererApproval?: true;
    approval?: () => ApprovalPreview | Promise<ApprovalPreview>;
    /** Resolves the reviewed description and payload asynchronously, for example a priced quote. */
    quote?: () => Promise<{ description: string; payload: unknown }>;
    apply: () => Promise<{ output: unknown; inverse?: Inverse }>;
  };
};

export type Operation = {
  id: string; command: string; actor: Caller['actor']; scope: string; turn: string;
  risk: Risk; at: number; state: 'started' | 'applied' | 'failed' | 'undone';
  /** Registry review only. The boolean approval port reports expiry as a decline. */
  approvalDecision?: 'approved' | 'declined' | 'cancelled';
};
export type ApprovalPreview = { title: string; detail: string; confirmLabel: string; rows?: { label: string; value: string }[]; browserAccess?: BrowserAccess };
export type Approval = {
  id: string; command: string; description: string; payload: unknown;
  preview?: ApprovalPreview;
  risk?: Risk;
  chooseBrowserAccess?: (value: BrowserAccess) => void;
};

// Some integrations own confirmation only for specific callers, so resolve delegation on every invocation.
function delegatesApproval<C extends Caller>({ handlesApproval }: Command<C>, caller: C) {
  return handlesApproval === true || handlesApproval?.(caller);
}

type ResultObserver<C> = (input: { id: string; input: unknown; caller: C; output: unknown }) => unknown;

type UndoIssue = { command: string; status: 'unavailable' | 'stale' | 'skipped'; reason: string };
type Applied = Operation & { inverse?: Inverse; inverseFailure?: UndoIssue };

function undoIssue({ command, inverse }: Applied, allowed: (id: string) => boolean): UndoIssue | undefined {
  if (!allowed(command)) return { command, status: 'skipped', reason: 'This command is unavailable in this chat.' };
  if (!inverse) return { command, status: 'unavailable', reason: 'No inverse was recorded for this change.' };
}

function undoFailure({ command, error, reported }: { command: string; error: unknown; reported: boolean }): UndoIssue {
  if (error instanceof StaleInverseError) return { command, status: 'stale', reason: 'The target changed after the original command.' };
  return { command, status: 'skipped', reason: reported && error instanceof Error ? error.message : 'Review the change before trying to undo it again.' };
}

/** An inverse refused to overwrite state that changed after the original command. */
export class StaleInverseError extends Error {}

export class CommandApprovalError extends Error {
  constructor(readonly status: 'declined' | 'cancelled') {
    super(status === 'cancelled' ? 'Command approval was cancelled.' : 'Command approval was declined or expired.');
  }
}

type RevisionReader = () => string | Promise<string> | undefined;

function approvalRevision(id: string, revision?: RevisionReader, reason?: string): RevisionReader {
  if (revision) return revision;
  if (!reason?.trim() || /[\r\n]/u.test(reason)) {
    throw new Error(`Command ${id} requires a revision reader or a one-line stateless freshness reason.`);
  }
  return () => undefined;
}

async function readReviewedRevision(revision: RevisionReader) {
  try { return await revision(); }
  catch (error) { throw new CommandRefusal('CHANGED', undefined, { cause: error }); }
}

function approvalRecheck(revision: RevisionReader, reviewed: string | undefined, input: unknown, payload: string) {
  return async () => {
    if (await readReviewedRevision(revision) !== reviewed || canonical(input) !== payload) {
      throw new CommandRefusal('CHANGED');
    }
  };
}

function approvalPayload(quoted: { payload: unknown } | undefined, details: (() => unknown) | undefined, input: unknown) {
  if (quoted) return JSON.parse(canonical(quoted.payload));
  return JSON.parse(canonical(details ? details() : input));
}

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
  readonly #turnCalls = new Map<string, Promise<unknown>>();
  readonly #history: Applied[] = [];
  readonly #options: { newId: () => string; now: () => number; log: (entry: Operation) => void;
    approve: (proposal: Approval, caller: C) => Promise<boolean>; decorate?: (command: Command<C>) => Command<C>; run?: RunCommandOperation };
  #afterApply?: ResultObserver<C>;
  #revision = 0;
  #writes = 0;
  #undoing = false;

  constructor(options: {
    newId: () => string; now: () => number; log: (entry: Operation) => void;
    approve: (proposal: Approval, caller: C) => Promise<boolean>; decorate?: (command: Command<C>) => Command<C>; run?: RunCommandOperation;
  }) {
    this.#options = options;
  }

  register(command: Command<C>) {
    const { id } = command.info;
    if (this.#commands.has(id)) throw new Error('Duplicate command: ' + id);
    const registered = this.#options.decorate?.(command) ?? command;
    if (registered.info.agentNeedsPerson && registered.handlesApproval) {
      throw new Error(`Command ${id} cannot combine agentNeedsPerson with handlesApproval.`);
    }
    this.#commands.set(id, registered);
    this.#revision++;
  }

  observeResults(observer: ResultObserver<C>) {
    this.#afterApply = observer;
  }

  revision() { return this.#revision; }
  allInfos() { return [...this.#commands.values()].map(({ info }) => info); }
  list() { return [...this.#commands.values()].filter(({ available }) => available?.() !== false).map(({ info }) => info); }
  describe(id: string) {
    const command = this.#commands.get(id);
    return command?.available?.() === false ? null : command?.info ?? null;
  }

  inputIssues(id: string, raw: unknown) { return this.#commands.get(id)?.inputIssues?.(raw); }

  async invoke(id: string, raw: unknown, caller: C) {
    const work = () => this.#invoke(id, { raw, caller });
    const command = this.#commands.get(id);
    const operation = command ? id : 'commands.invoke';
    const labels = { actor: caller.actor, origin: caller.origin, ...(caller.turn ? { turn: caller.turn } : {}) };
    const run = () => this.#options.run ? this.#options.run(operation, work, labels) : work();
    if (!command?.oncePerAgentTurn || caller.actor !== 'agent' || raw === undefined) return run();
    const key = JSON.stringify([id, caller.scope, caller.turn, canonical(raw)]);
    const existing = this.#turnCalls.get(key);
    if (existing) return existing;
    const result = run();
    if (this.#turnCalls.size >= 500) this.#turnCalls.delete(this.#turnCalls.keys().next().value!);
    this.#turnCalls.set(key, result);
    return result;
  }

  async #invoke(id: string, { raw, caller }: { raw: unknown; caller: C }) {
    const command = this.#commands.get(id);
    if (!command || command.available?.() === false) throw new CommandRefusal('UNAVAILABLE');
    const entry = this.#operation({ command: id, caller, risk: command.info.risk });
    try {
      const { input, prepared } = this.#prepareOperation(command, raw, caller, entry);
      const revalidate = await this.#verifyApproval(entry, { command, input, prepared, caller });
      const apply = async () => {
        await revalidate?.();
        caller.signal?.throwIfAborted();
        return id === 'undo.apply' ? prepared.apply() : this.#apply(prepared);
      };
      const { output, inverse } = await (prepared.serialize ? prepared.serialize(apply) : apply());
      this.#completeOperation(entry, inverse);
      return await this.#observe({ id, input, caller, output });
    } catch (error) {
      this.#options.log({ ...entry, state: 'failed' });
      throw error;
    }
  }

  #prepareOperation(command: Command<C>, raw: unknown, caller: C, entry: Operation) {
    try {
      if (caller.actor === 'agent' && command.info.uiOnly) throw new CommandRefusal('HUMAN_REQUIRED');
      const input = structuredClone(raw);
      const prepared = command.prepare(input, { ...caller, operationId: entry.id });
      entry.risk = prepared.risk;
      return { input, prepared };
    } finally {
      this.#options.log({ ...entry });
    }
  }

  #operation({ command, caller: { actor, scope, turn }, risk }: { command: string; caller: C; risk: Risk }): Operation {
    const { now, newId } = this.#options;
    return { id: newId(), command, actor, scope, turn, at: now(), risk, state: 'started' };
  }

  #completeOperation(entry: Operation, inverse?: Inverse) {
    this.#options.log({ ...entry, state: 'applied' });
    if (entry.risk === 'read' || entry.command === 'undo.apply') return;
    this.#history.push({ ...entry, state: 'applied', inverse });
    if (this.#history.length > 500) this.#history.shift();
  }

  async #observe(result: Parameters<ResultObserver<C>>[0]) {
    if (!this.#afterApply) return result.output;
    try { return await this.#afterApply(result); }
    catch (error) {
      // This command already applied. Record observer faults without turning a successful write into a retry.
      const run = this.#options.run;
      if (run) await run('commands.observe_result', async () => { throw error; }).then(undefined, () => undefined);
      return result.output;
    }
  }

  async #verifyApproval(entry: Operation, { command, input, prepared, caller }: { command: Command<C>; input: unknown;
    prepared: ReturnType<Command<C>['prepare']>; caller: C }) {
    if (delegatesApproval(command, caller)) return;
    // An agent can arrive through a new transport and still needs a person's approval.
    const personConfirms = (command.info.agentNeedsPerson || prepared.needsApprovalForInput) && caller.actor === 'agent';
    const reviewableRisk = ['external', 'destructive'].includes(prepared.risk);
    const originCanPrompt = caller.origin === 'ai-run' || prepared.requiresRendererApproval;
    if (!personConfirms && !(reviewableRisk && originCanPrompt)) return;
    const checkTarget = await this.#requireApproval(entry, command.info, input, prepared, caller);
    return async () => {
      if (command.available?.() === false) throw new CommandRefusal('UNAVAILABLE');
      await checkTarget();
    };
  }

  #recordApproval(entry: Operation, accepted: boolean, signal?: AbortSignal) {
    entry.approvalDecision = accepted ? 'approved' : signal?.aborted ? 'cancelled' : 'declined';
    // Persist consent before any side effect, even if the command never finishes.
    this.#options.log({ ...entry });
    if (!accepted || signal?.aborted) throw new CommandApprovalError(signal?.aborted ? 'cancelled' : 'declined');
  }

  async #requireApproval(entry: Operation, info: CommandInfo, input: unknown, { revision: revisionOf, freshnessReason, approval, approvalDetails: details, selectBrowserAccess, quote, risk }: ReturnType<Command<C>['prepare']>, caller: C) {
    const revision = approvalRevision(info.id, revisionOf, freshnessReason);
    const payload = canonical(input);
    const quoted = await quote?.();
    // A quote can discover dependencies such as the credential or source record.
    const checkTarget = approvalRecheck(revision, await revision(), input, payload);
    const review = approvalPayload(quoted, details, input);
    const preview = await approval?.();
    let browserAccess: BrowserAccess | undefined;
    const accepted = await this.#options.approve({
      id: this.#options.newId(), command: info.id, description: quoted?.description ?? info.description,
      payload: review, preview, risk,
      ...(selectBrowserAccess && preview?.browserAccess && { chooseBrowserAccess: (value: BrowserAccess) => { browserAccess = value; } }),
    }, caller);
    this.#recordApproval(entry, accepted, caller.signal);
    return async () => {
      await checkTarget();
      if (browserAccess !== undefined) selectBrowserAccess?.(browserAccess);
    };
  }

  async #apply(prepared: ReturnType<Command<C>['prepare']>) {
    if (prepared.risk === 'read') return prepared.apply();
    if (this.#undoing) throw new CommandRefusal('BUSY');
    this.#writes++;
    try { return await prepared.apply(); }
    finally { this.#writes--; }
  }

  #undoPlan({ scope, actor }: C) {
    const operations = this.#history.filter((item) => item.scope === scope && item.actor === actor);
    const turn = operations.at(-1)?.turn ?? null;
    return { turn, entries: operations.filter((item) => item.turn === turn).reverse() };
  }

  undoTarget(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    if (this.#writes || this.#undoing) return { status: 'busy' as const, turn: null, operations: [] };
    const { turn, entries } = this.#undoPlan(caller);
    return { status: turn === null ? 'empty' : 'ready', turn, operations: entries.map((operation) =>
      undoIssue(operation, commandAllowed) ?? operation.inverseFailure ?? { command: operation.command, status: 'available' as const }) };
  }

  async undo(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    const work = () => this.#undo(caller, commandAllowed);
    return this.#options.run ? this.#options.run('commands.undo', work) : work();
  }

  async #undo(caller: C, commandAllowed: (id: string) => boolean) {
    if (this.#writes || this.#undoing) throw new CommandRefusal('BUSY');
    const { turn: target, entries } = this.#undoPlan(caller);
    const result = { turn: target, undone: [] as string[], skipped: [] as UndoIssue[] };
    if (target === null) return result;
    const entry = this.#operation({ command: 'undo', caller, risk: 'local-reversible' });
    this.#options.log(entry);
    this.#undoing = true;
    try {
      for (const operation of entries) {
        const issue = await this.#undoOne(operation, commandAllowed);
        if (issue) result.skipped.push(issue);
        else result.undone.push(operation.command);
      }
      this.#options.log({ ...entry, state: 'applied' });
      return result;
    } catch (error) {
      this.#options.log({ ...entry, state: 'failed' });
      throw error;
    } finally { this.#undoing = false; }
  }

  async #undoOne(operation: Applied, commandAllowed: (id: string) => boolean): Promise<UndoIssue | undefined> {
    const issue = undoIssue(operation, commandAllowed);
    if (issue) return issue;
    const { inverse, command } = operation;
    if (!inverse) return { command, status: 'unavailable', reason: 'No inverse was recorded for this change.' };
    const undo = this.#options.run ?? ((_name, work) => work());
    try { await undo('commands.apply_inverse', async () => {
      try { await inverse(); }
      catch (error) { if (error instanceof StaleInverseError) return error; throw error; }
    }).then((stale) => { if (stale) throw stale; }); }
    catch (error) { return operation.inverseFailure = undoFailure({ command, error, reported: Boolean(this.#options.run) }); }
    this.#history.splice(this.#history.indexOf(operation), 1);
    this.#options.log({ ...operation, state: 'undone' });
  }
}
