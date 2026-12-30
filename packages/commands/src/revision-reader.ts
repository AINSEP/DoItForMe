import type { ApprovalBinding, Target } from './freshness.js';

/** Adapt a feature reader that works with parsed command input. */
export function revisionBinding<Input, Actor>(
  definitionVersion: string,
  kind: string,
  schema: { parse(raw: unknown): Input },
  read: (input: Input, actor: Actor) => string | readonly Target[] | Promise<string | readonly Target[]>,
  target?: 'input',
): ApprovalBinding<Actor> {
  return {
    definitionVersion, target,
    freshness: {
      kind: 'revision',
      async readRevision(actor, inputJson) {
        const result = await read(schema.parse(JSON.parse(inputJson)), actor);
        return typeof result === 'string' ? [{ kind, id: inputJson, version: result }] : result;
      },
    },
  };
}
