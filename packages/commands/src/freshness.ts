export const CHANGED = 'CHANGED' as const;

export type Target = { readonly kind: string; readonly id: string; readonly version: string };

export interface ApprovalBinding<Actor> {
  readonly definitionVersion: string;
  /** The complete approved target is identified by the command input. */
  readonly target?: 'input';
  readonly freshness:
    | { readonly kind: 'revision'; readRevision(actor: Actor, inputJson: string): Promise<readonly Target[]> }
    | { readonly kind: 'stateless'; readonly reason: string };
}

export type ApprovalCommandSpec<Actor> = {
  readonly id: string;
  readonly gated: boolean;
  readonly approvalBinding?: ApprovalBinding<Actor>;
};

export function validateApprovalBinding<Actor>(id: string, binding?: ApprovalBinding<Actor>): ApprovalBinding<Actor> {
  if (validBinding(binding)) return binding;
  throw new Error(bindingRequirement(id));
}

function validBinding<Actor>(binding?: ApprovalBinding<Actor>): binding is ApprovalBinding<Actor> {
  return Boolean(binding && typeof binding.definitionVersion === 'string' && binding.definitionVersion.trim() && validFreshness(binding.freshness));
}

function bindingRequirement(id: string) {
  return `Command ${id} requires an approval binding with a definition version and a revision reader or a non-empty stateless reason.`;
}

function validFreshness<Actor>(freshness: ApprovalBinding<Actor>['freshness'] | undefined) {
  if (freshness?.kind === 'revision') return typeof freshness.readRevision === 'function';
  return freshness?.kind === 'stateless' && typeof freshness.reason === 'string' && Boolean(freshness.reason.trim());
}

export function checkApprovalCoverage<Actor>(specs: readonly ApprovalCommandSpec<Actor>[]) {
  return specs.flatMap(({ id, gated, approvalBinding }) => {
    if (!gated && !approvalBinding) return [];
    return validBinding(approvalBinding) ? [] : [{ id, message: bindingRequirement(id) }];
  });
}

export class ApprovalChanged extends Error {
  readonly code = CHANGED;

  constructor(options?: ErrorOptions) {
    super('The approved binding changed. Invoke the command again for a new approval.', options);
  }
}

/** Serialize by key so object property order does not affect an approval. JSON payloads only. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value).filter(([, item]) => item !== undefined).sort(([left], [right]) => left < right ? -1 : Number(left > right))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item)).join(',') + '}';
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('Approval requires a JSON payload.');
  return encoded;
}

type Invocation<Actor> = {
  readonly actor: Actor;
  readonly actorIdentity: unknown;
  readonly operation: unknown;
  readonly input: unknown;
};

function targetKey({ kind, id, version }: Target) {
  if (typeof kind !== 'string' || typeof id !== 'string' || typeof version !== 'string') {
    throw new Error('Approval target requires a kind, ID and version.');
  }
  return JSON.stringify([kind, id, version]);
}

export type FrozenApproval = {
  readonly fingerprint: string;
  readonly targets: readonly Target[];
};

const compare = (left: string, right: string) => left < right ? -1 : Number(left > right);

function freezeTargets(targets: readonly Target[]) {
  const triples = new Map(targets.map(({ kind, id, version }) => {
    const target = Object.freeze({ kind, id, version });
    return [targetKey(target), target] as const;
  }));
  const frozen = [...triples.values()].sort((left, right) =>
    compare(left.kind, right.kind) || compare(left.id, right.id) || compare(left.version, right.version));
  return Object.freeze(frozen);
}

export async function freezeApproval<Actor>(binding: ApprovalBinding<Actor>, invocation: Invocation<Actor>): Promise<FrozenApproval> {
  const { actor, actorIdentity, operation, input } = invocation;
  const { definitionVersion, freshness } = binding;
  try {
    const inputJson = canonical(input);
    const context = canonical({ actorIdentity, operation, inputJson, definitionVersion });
    const read = freshness.kind === 'revision' ? await freshness.readRevision(actor, inputJson) : [];
    const targets = freezeTargets(read);
    const declaration = freshness.kind === 'stateless' ? freshness.reason : undefined;
    const fingerprint = canonical({ context, kind: freshness.kind, declaration, targets });
    return Object.freeze({ fingerprint, targets });
  } catch (cause) {
    throw new ApprovalChanged({ cause });
  }
}

export async function revalidateApproval<Actor>(reviewed: FrozenApproval, binding: ApprovalBinding<Actor>, invocation: Invocation<Actor>) {
  const current = await freezeApproval(binding, invocation);
  if (current.fingerprint !== reviewed.fingerprint) throw new ApprovalChanged();
  return reviewed.targets;
}
