import type { Inverse } from './output.js';

/** An inverse refused to overwrite state that changed after the original command. */
export class StaleInverseError extends Error {}

type ReadRevision = (id: string) => number | undefined;
type Revision = { id: string; revision: number };
type RevisionStep = { read: ReadRevision; id: string; expected: number; previous: number | undefined };
const steps = new WeakMap<Inverse, RevisionStep>();

/** An undo can restore earlier contents while the storage revision continues increasing. */
export function revisionedInverses(read: ReadRevision) {
  const aliases = new Map<string, { physical: number; logical: number }>();
  const logical = (id: string, revision: number | undefined) => {
    const alias = aliases.get(id);
    return alias && alias.physical === revision ? alias.logical : revision;
  };
  const current = (id: string) => logical(id, read(id));
  return ({ id, revision }: Revision, previousRevision: number | undefined,
    apply: (actual: number) => number | void | Promise<number | void>): Inverse => {
    const expected = logical(id, revision) ?? revision;
    const previous = logical(id, previousRevision);
    const inverse: Inverse = async () => {
      const actual = read(id);
      if (actual === undefined || logical(id, actual) !== expected) throw new StaleInverseError();
      const physical = await apply(actual);
      aliases.delete(id);
      if (physical === undefined || previous === undefined) return;
      if (aliases.size >= 500) aliases.delete(aliases.keys().next().value!);
      aliases.set(id, { physical, logical: previous });
    };
    steps.set(inverse, { read: current, id, expected, previous });
    return inverse;
  };
}

/** Preview inverse revisions in execution order without writing to storage. */
export function projectUndoRevisions() {
  const targets = new Map<ReadRevision, Map<string, number | undefined>>();
  return (inverse: Inverse) => {
    const step = steps.get(inverse);
    if (!step) return true;
    const { read, id, expected, previous } = step;
    const revisions = targets.get(read) ?? new Map<string, number | undefined>();
    const current = revisions.has(id) ? revisions.get(id) : read(id);
    if (current !== expected) return false;
    revisions.set(id, previous);
    targets.set(read, revisions);
    return true;
  };
}
