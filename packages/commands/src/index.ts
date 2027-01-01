import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { ApprovalChanged, CHANGED, canonical, freezeApproval, revalidateApproval, validateApprovalBinding, type ApprovalBinding, type Target } from './freshness.js';
export { CHANGED, type ApprovalBinding, type Target } from './freshness.js';
export { revisionBinding } from './revision-reader.js';
export { agentDestructive, trashReview, undoTrashReview } from './trash-review.js';
import { CommandPreflightRefusal, CommandRefusal, type RunCommandOperation } from './failures.js';
export { CommandPreflightRefusal, CommandRefusal, type CommandCallerLabels, type CommandRefusalCode, type RunCommandOperation } from './failures.js';
import { projectUndoRevisions, StaleInverseError } from './inverse-revisions.js';
export { revisionedInverses, StaleInverseError } from './inverse-revisions.js';
import { minimalExample } from './examples.js';
import { sharedSignal } from './shared-run.js';
export { jsonResult, jsonOutput, withCommandUndo, recordedInverse, trashingInverse } from './output.js';

export type Risk = 'read' | 'local-reversible' | 'bulk' | 'external' | 'destructive' | 'secret';
/** Assigned by the calling transport. Command input never supplies the caller. */
export type Caller = (
  { actor: 'user'; origin: 'renderer' } | { actor: 'agent'; origin: 'ai-run' }
) & { scope: string; turn: string; operationId?: string; signal?: AbortSignal };
import { inverseTrashes, type Inverse } from './output.js';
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

type SerializeCommand = <T>(run: () => Promise<T>) => Promise<T>;

type PlannedEffect<O extends z.ZodType> = {
  risk: Risk;
  approval?: () => ApprovalPreview;
  apply: () => z.input<O> | Promise<z.input<O>>;
};

type CommandSpec<C extends Caller, I extends z.ZodType, O extends z.ZodType> = {
  id: string; description: string; risk: Risk;
  input: I; output: O;
  inputSchema?: Schema; outputSchema?: Schema; usageNotes?: string; uiOnly?: boolean; humanStep?: HumanStep; example?: z.input<I>; background?: boolean; guidanceCapabilities?: readonly string[];
  inverse?: (input: z.output<I>, caller: C) => (output: z.output<O>, raw: z.input<O>) => Inverse | undefined;
  approvalBinding?: ApprovalBinding<C>;
  serialize?: SerializeCommand;
  approvalCopy?: ApprovalCopy;
  /** Undefined keeps the plain card for this input. */
  approval?: (input: z.output<I>, caller: C) => ApprovalPreview | undefined | Promise<ApprovalPreview | undefined>;
  selectBrowserAccess?: (input: z.output<I>, access: BrowserAccess, caller: C) => z.output<I>;
  riskFor?: (input: z.output<I>, caller: C) => Risk;
  approvalDetails?: (input: z.output<I>, caller: C) => unknown;
  /** Explicit outbound consent for a renderer-initiated upload. */
  requiresRendererApproval?: true; oncePerAgentTurn?: true;
  /** A person must confirm when the AI calls this, whatever its risk. The person's own click needs no card. */
  agentNeedsPerson?: true | ((input: z.output<I>) => boolean);
  handlesApproval?: ApprovalDelegation<C>;
  localRiskFor?: (input: z.output<I>, caller: C) => Exclude<Risk, 'external' | 'destructive'>;
} & ({
  /** Use reviewed target IDs for actions whose targets are resolved from changing application state. */
  apply: (input: z.output<I>, caller: C, reviewedTargets?: readonly Target[]) => z.input<O> | Promise<z.input<O>>;
  plan?: never;
} | {
  /** Plan cards and effects from the same state at preparation time. */
  plan: (input: z.output<I>, caller: C) => PlannedEffect<O>;
  apply?: never;
});

function prepareCommand<C extends Caller, I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>, raw: unknown, caller: C): ReturnType<Command<C>['prepare']> {
  let input = parseInput(spec.input, raw);
  const plan = spec.plan?.(input, caller);
  const approval = plan?.approval ?? (spec.approval && (() => spec.approval!(input, caller)));
  return {
    risk: plan?.risk ?? commandRisk(spec, input, caller),
    serialize: spec.serialize,
    approvalDetails: spec.approvalDetails ? () => spec.approvalDetails!(input, caller) : undefined,
    selectBrowserAccess: spec.selectBrowserAccess ? (value) => { input = parseInput(spec.input, spec.selectBrowserAccess!(input, value, caller)); } : undefined,
    needsApprovalForInput: typeof spec.agentNeedsPerson === 'function' && spec.agentNeedsPerson(input),
    requiresRendererApproval: spec.requiresRendererApproval,
    approval,
    apply: async (reviewedTargets) => {
      const undo = spec.inverse?.(input, caller);
      const raw = await (plan ? plan.apply() : spec.apply!(input, caller, reviewedTargets));
      const output = parseOutput(spec.output, raw);
      return { output, inverse: undo?.(output, raw) };
    },
  };
}

function commandRisk<C extends Caller, I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>, input: z.output<I>, caller: C) {
  return spec.riskFor?.(input, caller) ?? spec.localRiskFor?.(input, caller) ?? spec.risk;
}

function commandMayPrompt<C extends Caller, I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>) {
  return Boolean(spec.plan || spec.riskFor || spec.agentNeedsPerson);
}

function approvalMetadata<C extends Caller, I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>) {
  if (typeof spec.agentNeedsPerson === 'function' && spec.handlesApproval) {
    throw new Error(`Command ${spec.id} cannot combine agentNeedsPerson with handlesApproval.`);
  }
  return spec.agentNeedsPerson === true ? { agentNeedsPerson: true as const } : {};
}

// Every catalog listing reads every example; generating one builds and validates candidate inputs.
function once<T>(make: () => T) {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

/** The typed input, result and inverse stay together when commands enter the heterogeneous registry. */
export function defineCommand<C extends Caller>() {
  return <I extends z.ZodType, O extends z.ZodType>(spec: CommandSpec<C, I, O>): Command<C> => {
    const inputSchema = spec.inputSchema ?? z.toJSONSchema(spec.input, { io: 'input' });
    const inputIssues = (raw: unknown) => spec.input.safeParse(raw).error;
    const mayPrompt = commandMayPrompt(spec);
    const generated = once(() => minimalExample(inputSchema, (raw) => !inputIssues(raw)));
    if (spec.example !== undefined && inputIssues(spec.example)) throw new Error(`Invalid example for ${spec.id}.`);
    return {
      info: {
        id: spec.id, description: spec.description, risk: spec.risk, undoable: Boolean(spec.inverse), uiOnly: spec.uiOnly, background: spec.background,
        ...(spec.guidanceCapabilities ? { guidanceCapabilities: spec.guidanceCapabilities } : {}),
        inputSchema, surfaceInput: spec.inputSchema ?? spec.input, usageNotes: spec.usageNotes, ...modelInputExample(spec),
        ...approvalMetadata(spec),
        ...(spec.approvalCopy ? { approvalCopy: spec.approvalCopy } : {}),
        ...(spec.humanStep ? { humanStep: spec.humanStep } : {}),
        get example() { return spec.uiOnly ? undefined : spec.example ?? generated(); },
        outputSchema: spec.outputSchema ?? z.toJSONSchema(spec.output),
      },
      inputIssues, approvalBinding: spec.approvalBinding, mayPrompt, previews: Boolean(spec.approval || spec.plan),
      requiresRendererApproval: spec.requiresRendererApproval, oncePerAgentTurn: spec.oncePerAgentTurn, handlesApproval: spec.handlesApproval,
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
  approvalBinding?: ApprovalBinding<C>;
  mayPrompt?: boolean;
  requiresRendererApproval?: true;
  /** The command words its own review from the input, so its card can name what it will change. */
  previews?: boolean;
  inputIssues?: (raw: unknown) => z.ZodError | undefined;
  prepare: (input: unknown, caller: C) => {
    risk: Risk;
    approvalInput?: unknown;
    readQuoteTargets?: () => Promise<readonly Target[]>;
    serialize?: SerializeCommand;
    approvalDetails?: () => unknown;
    selectBrowserAccess?: (value: BrowserAccess) => void;
    needsApprovalForInput?: boolean;
    requiresRendererApproval?: true;
    approval?: () => ApprovalPreview | undefined | Promise<ApprovalPreview | undefined>;
    /** Resolves the reviewed description and payload asynchronously, for example a priced quote. */
    quote?: () => Promise<{ description: string; payload: unknown }>;
    apply: (reviewedTargets?: readonly Target[]) => Promise<{ output: unknown; inverse?: Inverse }>;
  };
};

export type Operation = {
  id: string; command: string; actor: Caller['actor']; scope: string; turn: string;
  risk: Risk; at: number; state: 'started' | 'applied' | 'failed' | 'undone';
  /** Decision for the registry review, when one was requested. */
  approvalDecision?: 'approved' | 'declined' | 'expired' | 'cancelled';
};
export type ApprovalPreview = { quote?: import('@jini-ai/core').ToolSpendQuote; title: string; detail: string; confirmLabel: string; rows?: { label: string; value: string; translateValue?: boolean; quiet?: boolean }[]; browserAccess?: BrowserAccess; revision?: string };
const unreadable = 'This item could not be found or read.';

/** For input that is only an ID: the record's name comes first, and the ID stays as a small extra row. */
export function namedReview({ title, actionVerb }: ApprovalCopy, { kind, name, id, rows = [] }: {
  kind: string; name: string | undefined; id: string; rows?: NonNullable<ApprovalPreview['rows']>;
}): ApprovalPreview {
  return { title, confirmLabel: actionVerb, detail: '',
    rows: [{ label: kind, value: name || unreadable, ...(!name && { translateValue: true }) }, ...rows, { label: 'ID', value: id, quiet: true }] };
}

export type Approval = {
  id: string; command: string; description: string; payload: unknown;
  preview?: ApprovalPreview;
  /** The command's own words, used where its preview gives no more specific title or button label. */
  copy?: ApprovalCopy;
  risk?: Risk;
  batchable?: false;
  chooseBrowserAccess?: (value: BrowserAccess) => void;
  /** Reports why a review was not accepted, before it resolves false. Sources that cannot know stay silent. */
  refused?: (reason: 'declined' | 'expired') => void;
};

// Some integrations own confirmation only for specific callers, so resolve delegation on every invocation.
function delegatesApproval<C extends Caller>({ handlesApproval }: Command<C>, caller: C) {
  return handlesApproval === true || handlesApproval?.(caller);
}

type TurnCall = { result: Promise<unknown>; shared: ReturnType<typeof sharedSignal>; started: boolean };

type ResultObserver<C> = (input: { id: string; input: unknown; caller: C; output: unknown }) => unknown;

type UndoIssue = { command: string; status: 'unavailable' | 'stale' | 'skipped'; reason: string };
type Applied = Operation & { inverse?: Inverse; inverseFailure?: UndoIssue };
type UndoPlan = { turn: string | null; entries: Applied[] };

function undoPlanIdentity({ turn, entries }: UndoPlan) {
  return JSON.stringify([turn, entries.map(({ id }) => id)]);
}

function staleIssue(command: string): UndoIssue {
  return { command, status: 'stale', reason: 'The target changed after the original command.' };
}

function projectedUndo({ entries }: UndoPlan, allowed: (id: string) => boolean) {
  const project = projectUndoRevisions();
  return entries.map((operation) => {
    const { inverse, inverseFailure, command } = operation;
    const issue = undoIssue(operation, allowed) ??
      (inverseFailure?.status === 'stale' || (inverse && !project(inverse)) ? staleIssue(command) : undefined);
    return { operation, issue };
  });
}

function plannedTrashes(plan: UndoPlan, allowed: (id: string) => boolean) {
  return projectedUndo(plan, allowed).flatMap(({ operation, issue }) => {
    const name = !issue && operation.inverse && inverseTrashes(operation.inverse);
    return name ? [{ operation: operation.id, name }] : [];
  });
}

type UndoSnapshot = { plan: UndoPlan; trashes: ReturnType<typeof plannedTrashes> };

function undoIssue({ command, inverse }: Applied, allowed: (id: string) => boolean): UndoIssue | undefined {
  if (!allowed(command)) return { command, status: 'skipped', reason: 'This command is unavailable in this chat.' };
  if (!inverse) return { command, status: 'unavailable', reason: 'No inverse was recorded for this change.' };
}

function undoFailure({ command, error, reported }: { command: string; error: unknown; reported: boolean }): UndoIssue {
  if (error instanceof StaleInverseError) return staleIssue(command);
  return { command, status: 'skipped', reason: reported && error instanceof Error ? error.message : 'Review the change before trying to undo it again.' };
}

const approvalFailures = {
  declined: 'Command approval was declined, so nothing ran.',
  expired: 'Command approval expired before anyone answered, so nothing ran.',
  cancelled: 'Command approval was cancelled.',
  'not-approved': 'Command approval was not given, so nothing ran.',
};

export class CommandApprovalError extends Error {
  constructor(readonly status: keyof typeof approvalFailures) {
    super(approvalFailures[status]);
  }
}

function approvalPayload(quoted: { payload: unknown } | undefined, details: (() => unknown) | undefined, input: unknown) {
  if (quoted) return JSON.parse(canonical(quoted.payload));
  return JSON.parse(canonical(details ? details() : input));
}

function approvalGated<C extends Caller>(command: Command<C>) {
  const { info } = command;
  if (command.handlesApproval === true) return false;
  if (info.uiOnly && !command.requiresRendererApproval) return false;
  return command.mayPrompt || info.agentNeedsPerson || ['external', 'destructive'].includes(info.risk);
}

const ownWords = ({ approvalCopy }: CommandInfo): Pick<Approval, 'copy'> => approvalCopy ? { copy: approvalCopy } : {};

function checklistReview<C>(binding: ApprovalBinding<C>, quoted: boolean): Pick<Approval, 'batchable'> {
  return quoted || (binding.freshness.kind === 'revision' && binding.target !== 'input') ? { batchable: false } : {};
}

function approvalBindingFor<C extends Caller>(command: Command<C>, readQuoteTargets?: () => Promise<readonly Target[]>) {
  const binding = validateApprovalBinding(command.info.id, command.approvalBinding);
  const { freshness } = binding;
  if (!readQuoteTargets || freshness.kind !== 'revision') return binding;
  return { ...binding, freshness: { ...freshness, readRevision: async (actor: C, inputJson: string) =>
    [...await freshness.readRevision(actor, inputJson), ...await readQuoteTargets()] } };
}

async function freezeInitialApproval<C>(binding: ApprovalBinding<C>, invocation: Parameters<typeof freezeApproval<C>>[1]) {
  try {
    return await freezeApproval(binding, invocation);
  } catch (error) {
    // A deliberate refusal while building the review is still the command's outcome.
    // Revalidation after acceptance treats any read failure as stale consent.
    if (error instanceof ApprovalChanged && (error.cause instanceof CommandPreflightRefusal || error.cause instanceof ToolInputError)) {
      throw error.cause;
    }
    throw error;
  }
}

/** A stale review may be retried. So may a run every caller left before its effect began. */
function mayRunAgain({ shared, started }: TurnCall, error: unknown) {
  if (error instanceof CommandRefusal && error.code === CHANGED) return true;
  return shared.signal.aborted && !started;
}

export class CommandRegistry<C extends Caller> {
  readonly #commands = new Map<string, Command<C>>();
  readonly #turnCalls = new Map<string, TurnCall>();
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
    if (approvalGated(registered) || registered.approvalBinding) validateApprovalBinding(id, registered.approvalBinding);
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

  /** Commands that can ask a person but have no words of their own, so their card would not say what it approves. */
  unworded() {
    return [...this.#commands.values()].filter((command) => approvalGated(command) && !command.info.approvalCopy && !command.previews)
      .map(({ info }) => info.id);
  }

  inputIssues(id: string, raw: unknown) { return this.#commands.get(id)?.inputIssues?.(raw); }

  async invoke(id: string, raw: unknown, caller: C): Promise<unknown> {
    const command = this.#commands.get(id);
    if (!command?.oncePerAgentTurn || caller.actor !== 'agent' || raw === undefined) return this.#run(id, raw, caller);
    return this.#invokeOncePerTurn(id, raw, caller);
  }

  #run(id: string, raw: unknown, caller: C, onApply?: () => void) {
    const work = () => this.#invoke(id, { raw, caller, onApply });
    const operation = this.#commands.has(id) ? id : 'commands.invoke';
    const labels = { actor: caller.actor, origin: caller.origin, ...(caller.turn ? { turn: caller.turn } : {}) };
    return this.#options.run ? this.#options.run(operation, work, labels, caller.signal) : work();
  }

  #invokeOncePerTurn(id: string, raw: unknown, caller: C): Promise<unknown> {
    const key = JSON.stringify([id, caller.scope, caller.turn, canonical(raw)]);
    const existing = this.#turnCalls.get(key);
    if (existing) {
      // Everyone who waited has left, so its cancellation is not this caller's answer.
      if (existing.shared.signal.aborted) return existing.result.catch((error: unknown) => {
        // Work that had begun may have had its effect, so it is never repeated within the turn.
        if (!mayRunAgain(existing, error)) throw error;
        return this.#invokeOncePerTurn(id, raw, caller);
      });
      existing.shared.join(caller.signal);
      return existing.result;
    }
    const shared = sharedSignal();
    shared.join(caller.signal);
    const call = { shared, started: false } as TurnCall;
    call.result = this.#run(id, raw, caller.signal ? { ...caller, signal: shared.signal } : caller, () => { call.started = true; });
    if (this.#turnCalls.size >= 500) this.#turnCalls.delete(this.#turnCalls.keys().next().value!);
    this.#turnCalls.set(key, call);
    void call.result.catch((error: unknown) => {
      if (this.#turnCalls.get(key) === call && mayRunAgain(call, error)) this.#turnCalls.delete(key);
    });
    return call.result;
  }

  async #invoke(id: string, { raw, caller, onApply }: { raw: unknown; caller: C; onApply?: (() => void) | undefined }) {
    const command = this.#commands.get(id);
    if (!command || command.available?.() === false) throw new CommandRefusal('UNAVAILABLE');
    const entry = this.#operation({ command: id, caller, risk: command.info.risk });
    try {
      const { input, prepared } = this.#prepareOperation(command, raw, caller, entry);
      const revalidate = await this.#verifyApproval(entry, { command, input, prepared, caller });
      const apply = async () => {
        const reviewedTargets = await revalidate?.();
        caller.signal?.throwIfAborted();
        onApply?.();
        return id === 'undo.apply' ? prepared.apply() : this.#apply(prepared, reviewedTargets);
      };
      const { output, inverse } = await (prepared.serialize ? prepared.serialize(apply) : apply());
      this.#completeOperation(entry, inverse);
      return await this.#observe({ id, input, caller, output });
    } catch (error) {
      this.#options.log({ ...entry, state: 'failed' });
      if (error instanceof ApprovalChanged) {
        // Keep stale consent retryable and surface deliberate command guidance.
        const reason = error.cause instanceof CommandRefusal ? error.cause.reason : undefined;
        throw new CommandRefusal(CHANGED, reason || error.message, { cause: error });
      }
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
    this.#recordDone(entry);
    if (entry.risk === 'read' || entry.command === 'undo.apply') return;
    this.#history.push({ ...entry, state: 'applied', inverse });
    if (this.#history.length > 500) this.#history.shift();
  }

  async #observe(result: Parameters<ResultObserver<C>>[0]) {
    if (!this.#afterApply) return result.output;
    try { return await this.#afterApply(result); }
    catch (error) {
      // This command already applied. Record observer faults without turning a successful write into a retry.
      await this.#reportFault('commands.observe_result', error);
      return result.output;
    }
  }

  // The effect already happened. A locked or failing ledger must not turn it into a failure that invites a retry.
  #recordDone(entry: Operation, state: 'applied' | 'undone' = 'applied') {
    try { this.#options.log({ ...entry, state }); }
    catch (error) { void this.#reportFault('commands.record_result', error); }
  }

  async #reportFault(operation: string, error: unknown) {
    const run = this.#options.run;
    if (run) await run(operation, async () => { throw error; }).then(undefined, () => undefined);
  }

  async #verifyApproval(entry: Operation, { command, input, prepared, caller }: { command: Command<C>; input: unknown;
    prepared: ReturnType<Command<C>['prepare']>; caller: C }) {
    if (delegatesApproval(command, caller)) return;
    // An agent can arrive through a new transport and still needs a person's approval.
    const personConfirms = (command.info.agentNeedsPerson || prepared.needsApprovalForInput) && caller.actor === 'agent';
    const reviewableRisk = ['external', 'destructive'].includes(prepared.risk);
    const originCanPrompt = caller.origin === 'ai-run' || prepared.requiresRendererApproval;
    if (!personConfirms && !(reviewableRisk && originCanPrompt)) return;
    const checkTarget = await this.#requireApproval(entry, command, prepared.approvalInput ?? input, prepared, caller);
    return async () => {
      if (command.available?.() === false) throw new ApprovalChanged();
      return checkTarget();
    };
  }

  #recordApproval(entry: Operation, { accepted, refusal, signal }: { accepted: boolean; refusal?: 'declined' | 'expired'; signal?: AbortSignal }) {
    const aborted = signal?.aborted;
    entry.approvalDecision = accepted ? 'approved' : aborted ? 'cancelled' : refusal ?? 'cancelled';
    // Persist consent before any side effect, even if the command never finishes.
    this.#options.log({ ...entry });
    if (!accepted || aborted) throw new CommandApprovalError(aborted ? 'cancelled' : refusal ?? 'not-approved');
  }

  async #requireApproval(entry: Operation, command: Command<C>, input: unknown, { readQuoteTargets, approval, approvalDetails: details, selectBrowserAccess, quote, risk }: ReturnType<Command<C>['prepare']>, caller: C) {
    const { info } = command;
    // A quote can discover dependencies such as the credential or source record.
    const quoted = await quote?.();
    const invocation = () => ({
      actor: { ...caller, operationId: entry.id },
      actorIdentity: { actor: caller.actor, origin: caller.origin, scope: caller.scope, turn: caller.turn },
      operation: { id: entry.id, command: info.id, risk },
      input,
    });
    const binding = () => approvalBindingFor(command, readQuoteTargets);
    const initial = binding();
    const reviewed = await freezeInitialApproval(initial, invocation());
    const review = approvalPayload(quoted, details, input);
    const preview = await approval?.();
    let browserAccess: BrowserAccess | undefined;
    let refusal: 'declined' | 'expired' | undefined;
    const accepted = await this.#options.approve({
      id: this.#options.newId(), command: info.id,
      // A person reads this. `info.description` is the usage guide written for the assistant.
      description: quoted?.description ?? info.approvalCopy?.summary ?? 'Review the details before allowing this action.',
      payload: review, preview, risk, ...ownWords(info),
      // Checklist grants only identify the input, so they cannot represent state-bound consent.
      ...checklistReview(initial, Boolean(quote)),
      refused: (reason) => { refusal = reason; },
      ...(selectBrowserAccess && preview?.browserAccess && { chooseBrowserAccess: (value: BrowserAccess) => { browserAccess = value; } }),
    }, caller);
    this.#recordApproval(entry, { accepted, refusal, signal: caller.signal });
    return async () => {
      let current: ApprovalBinding<C>;
      try { current = binding(); }
      catch (cause) { throw new ApprovalChanged({ cause }); }
      const targets = await revalidateApproval(reviewed, current, invocation());
      if (browserAccess !== undefined) selectBrowserAccess?.(browserAccess);
      return targets;
    };
  }

  async #apply(prepared: ReturnType<Command<C>['prepare']>, reviewedTargets?: readonly Target[]) {
    if (prepared.risk === 'read') return prepared.apply(reviewedTargets);
    if (this.#undoing) throw new CommandRefusal('BUSY');
    this.#writes++;
    try { return await prepared.apply(reviewedTargets); }
    finally { this.#writes--; }
  }

  #undoPlan({ scope, actor }: C): UndoPlan {
    const operations = this.#history.filter((item) => item.scope === scope && item.actor === actor);
    const turn = operations.at(-1)?.turn ?? null;
    return { turn, entries: operations.filter((item) => item.turn === turn).reverse() };
  }

  undoTarget(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    if (this.#writes || this.#undoing) return { status: 'busy' as const, turn: null, operations: [] };
    const plan = this.#undoPlan(caller);
    return { status: plan.turn === null ? 'empty' : 'ready', turn: plan.turn, operations: projectedUndo(plan, commandAllowed)
      .map(({ operation, issue }) => issue ?? operation.inverseFailure ?? { command: operation.command, status: 'available' as const }) };
  }

  /** The items that undoing this caller's latest turn would leave in Trash. */
  undoTrashes(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    return plannedTrashes(this.#undoPlan(caller), commandAllowed);
  }

  prepareUndo(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    const plan = this.#undoPlan(caller);
    const trashes = plannedTrashes(plan, commandAllowed);
    const work = () => this.#undo(caller, commandAllowed, { plan, trashes });
    return {
      trashes,
      apply: () => this.#options.run ? this.#options.run('commands.undo', work) : work(),
    };
  }

  async undo(caller: C, commandAllowed: (id: string) => boolean = () => true) {
    return this.prepareUndo(caller, commandAllowed).apply();
  }

  async #undo(caller: C, commandAllowed: (id: string) => boolean, { plan, trashes }: UndoSnapshot) {
    if (this.#writes || this.#undoing) throw new CommandRefusal('BUSY');
    const current = this.#undoPlan(caller);
    if (undoPlanIdentity(plan) !== undoPlanIdentity(current) ||
        JSON.stringify(trashes) !== JSON.stringify(plannedTrashes(current, commandAllowed))) throw new ApprovalChanged();
    const { turn: target, entries } = plan;
    const result = { turn: target, undone: [] as string[], skipped: [] as UndoIssue[] };
    if (target === null) return result;
    const entry = this.#operation({ command: 'undo', caller, risk: 'local-reversible' });
    this.#undoing = true;
    try {
      this.#options.log(entry);
      const reviewedTrash = new Set(trashes.map(({ operation }) => operation));
      for (const operation of entries) {
        const issue = await this.#undoOne(operation, commandAllowed, reviewedTrash);
        if (issue) result.skipped.push(issue);
        else result.undone.push(operation.command);
      }
      this.#recordDone(entry);
      return result;
    } catch (error) {
      this.#options.log({ ...entry, state: 'failed' });
      throw error;
    } finally { this.#undoing = false; }
  }

  async #undoOne(operation: Applied, commandAllowed: (id: string) => boolean, reviewedTrash: ReadonlySet<string>): Promise<UndoIssue | undefined> {
    const issue = undoIssue(operation, commandAllowed);
    if (issue) return issue;
    const { inverse, command } = operation;
    if (!inverse) return { command, status: 'unavailable', reason: 'No inverse was recorded for this change.' };
    if (inverseTrashes(inverse) && !reviewedTrash.has(operation.id)) return staleIssue(command);
    const undo = this.#options.run ?? ((_name, work) => work());
    try { await undo('commands.apply_inverse', async () => {
      try { await inverse(); }
      catch (error) { if (error instanceof StaleInverseError) return error; throw error; }
    }).then((stale) => { if (stale) throw stale; }); }
    catch (error) { return operation.inverseFailure = undoFailure({ command, error, reported: Boolean(this.#options.run) }); }
    this.#history.splice(this.#history.indexOf(operation), 1);
    this.#recordDone(operation, 'undone');
  }
}
