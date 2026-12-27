import { revisionBinding, CommandRefusal } from '@difm/commands';
import { defineCommand } from '@difm/commands';
import { jsonOutput, type TaskCommandCaller, type TaskCommandSink } from './shared.ts';
import { z } from 'zod';
import { redactData, redactSecrets } from '@difm/contracts';
import { referenceScope, referenceWriteInput, type ReferenceData } from '@difm/contracts';
import { trackerConfirmInput, trackerPreviewInput, type TrackerSource } from '@difm/contracts';
import type { TaskService } from '../adapters/tasks/service.ts';
import type { bindTrackerImport } from '../adapters/tasks/tracker.ts';

type Ports<C extends TaskCommandCaller> = {
  registry: TaskCommandSink<C>; tasks: TaskService; tracker: ReturnType<typeof bindTrackerImport>;
  readTracker: (reference: string, caller: C) => Promise<TrackerSource>;
};
function readReferences<C extends TaskCommandCaller>(tasks: TaskService, { typeId, query, kind, offset = 0, limit }: z.output<typeof referenceInput>, caller: C) {
  const term = query?.toLowerCase();
  const end = limit ?? (caller.actor === 'agent' ? 100 : undefined);
  const filter = <T extends object>(rows: T[], category: string) => {
    if (kind && kind !== category) return [];
    return rows.filter((entry) => !term || Object.values(entry).some((value) =>
      typeof value === 'string' && value.toLowerCase().includes(term))).slice(offset, end === undefined ? undefined : offset + end);
  };
  const result: ReferenceData = {
    answers: filter(tasks.references.answers({ typeId }), 'answer'),
    facts: filter(tasks.references.facts(), 'fact'),
    sites: filter(tasks.references.sites(), 'site'),
  };
  return caller.actor === 'agent' ? redactData(result) : result;
}

const referenceInput = referenceScope.partial().extend({
    query: z.string().trim().max(200).optional(),
    kind: z.enum(['answer', 'fact', 'site']).optional(),
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(200).optional(),
  });
// The labels of the Reference data form.
function factRows({ key, value, source }: { key: string; value: string; source: string }) {
  return Object.entries({ Fact: key, Text: value, Source: source }).map(([label, text]) => ({ label, value: redactSecrets({ input: text }) }));
}

function registerReferences<C extends TaskCommandCaller>({ registry, tasks }: Pick<Ports<C>, 'registry' | 'tasks'>) {
  const command = defineCommand<C>();
  const typeAccess = (typeId: string | undefined, caller: C) => {
    if (typeId && caller.actor === 'agent') tasks.types.requireEnabled({ id: typeId });
  };
  registry.register(command({ output: jsonOutput, id: 'task.references', description: 'List saved reusable answers, user profile facts with provenance, and site/domain notes.\nUse when: looking up stored facts, reusable form/task answers, or site notes before filling forms or creating tasks.\nDon\'t use when: saving or updating a fact, answer, or site note (use task.saveReference) or searching general chat memories (use memory.search).\nArguments: all optional — `typeId` (scope answers to an enabled task type), `query` (case-insensitive substring match, max 200 chars), `kind` ("answer" | "fact" | "site"), `offset` (default 0), `limit` (1–200; defaults to 100 per kind in chat).\nReturns: `{ answers, facts, sites }` arrays (redacted for agent callers).\nSide effects: none (read-only).\nFails when: CommandRefusal(\'INPUT\') on invalid filter fields or if `typeId` is disabled/unavailable for an agent caller.\nKeywords: list task references, user profile facts, reusable answers. Example requests: "what profile facts do you have saved for me?"; "check my saved site notes for this portal".',
    input: referenceInput, risk: 'read', apply: (input, caller) => {
      typeAccess(input.typeId, caller);
      return readReferences(tasks, input, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.saveReference', description: 'Save a reusable task answer, a user profile fact with source provenance, or a site/domain note.\nUse when: storing a reusable answer for a task type, recording a verified user fact (key, value, source), or saving notes about a website.\nDon\'t use when: reading existing references (use task.references) or saving general conversational memory (use Memory tools).\nArguments: discriminated by `kind` ("answer" | "fact" | "site") matching referenceWriteInput (`fact` includes key, value, and source; `answer` may include an enabled `typeId`). Never pass secrets or credentials from chat.\nReturns: `undefined` (void) on success.\nSide effects: upserts the reference in the task references store (writing a `fact` from chat is external risk and requires user confirmation of the exact value and source); does not modify existing tasks.\nFails when: CommandRefusal(\'INPUT\') if input contains credentials/secrets from chat, `typeId` is invalid/disabled, or schema fails; CommandApprovalError if fact confirmation is declined/cancelled; CommandRefusal(\'CHANGED\') if the existing fact changed before apply; CommandRefusal(\'BUSY\') during undo.\nKeywords: save profile fact, save reusable answer, save site note. Example requests: "remember my business address as a profile fact"; "save a note about how this vendor site handles logins".',
    input: referenceWriteInput, risk: 'local-reversible',
    riskFor: (input, caller) => input.kind === 'fact' && caller.actor === 'agent' ? 'external' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'task.saveReference', referenceWriteInput, (input) => input.kind === 'fact'
      ? JSON.stringify(tasks.references.facts().find(({ key }) => key === input.key) ?? null)
      : ''),
    approval: (input) => ({ title: 'Save profile fact', detail: '', rows: input.kind === 'fact' ? factRows(input) : [], confirmLabel: 'Save fact' }),
    apply: (input, caller) => {
      if (input.kind === 'answer' && input.typeId) {
        typeAccess(input.typeId, caller);
        tasks.types.get({ id: input.typeId });
      }
      if (caller.actor === 'agent' && JSON.stringify(redactData(input)) !== JSON.stringify(input)) {
        throw new CommandRefusal('INPUT', 'Task references cannot store credentials from chat.');
      }
      tasks.references.save(input);
    } }));

}

function registerTrackerCommands<C extends TaskCommandCaller>({ registry, tracker, readTracker }: Omit<Ports<C>, 'tasks'>) {
  const command = defineCommand<C>();
  const scope = (caller: C) => caller.actor + ':' + caller.scope;
  const staged = (input: { token: string } | { previewId: string }, caller: C) => ({ token: 'token' in input ? input.token : input.previewId, scope: scope(caller) });
  registry.register(command({ output: jsonOutput, id: 'task.previewTracker', description: 'Stage Markdown or CSV tracker rows (or a `LIB:` file) to preview how they will import into a task type.\nUse when: preparing a bulk tracker import so the user can review parsed rows before confirming with task.confirmTracker.\nDon\'t use when: committing the staged import (use task.confirmTracker) or discovering which task types support import (use task.types).\nArguments: `typeId` plus one of inline `markdown`, inline `csv`, or an authorized `reference` (`LIB:<uuid>`).\nReturns: parsed preview rows and `previewId` (or `token` for user callers; redacted for agent callers) to pass to task.confirmTracker.\nSide effects: stages a scoped preview in memory/tracker state; does not create or modify any tasks until task.confirmTracker runs.\nFails when: CommandRefusal(\'INPUT\') on invalid input, unsupported typeId, or unreadable source; ToolInputError if a `LIB:` reference is not authorized; CommandRefusal(\'BUSY\') during undo.\nKeywords: preview tracker import, parse csv tasks, stage markdown table. Example requests: "preview importing this CSV into my Applications tracker"; "stage these Markdown rows as tasks".',
    input: trackerPreviewInput, risk: 'local-reversible', apply: async (input, caller) => {
      const source = 'reference' in input ? await readTracker(input.reference, caller) : input;
      const preview = await tracker.preview({ typeId: input.typeId, source, scope: scope(caller), signal: caller.signal });
      if (caller.actor !== 'agent') return preview;
      const { token: previewId, ...rows } = preview;
      return { ...redactData(rows), previewId };
    } }));
  registry.register(command({ id: 'task.confirmTracker', approvalCopy: { title: 'Import these rows as tasks?', summary: 'Creates the listed rows as tasks in this workspace.', actionVerb: 'Import' }, description: 'Import previously staged tracker rows after owner confirmation.\nUse when: the user is ready to commit the exact rows staged by a fresh task.previewTracker call in this conversation.\nDon\'t use when: parsing or previewing raw CSV/Markdown first (use task.previewTracker).\nArguments: `previewId` (from task.previewTracker in agent chat) or `token` (for user callers).\nReturns: the tracker import confirmation result from tracker.confirm.\nSide effects: creates/imports the staged task rows (external risk with approval in chat, bulk risk for user callers); clears/consumes the staged preview.\nFails when: CommandRefusal(\'INPUT\') if previewId/token is missing, expired, or from another scope; CommandApprovalError if declined/cancelled; CommandRefusal(\'CHANGED\') if the staged review revision changed; CommandRefusal(\'BUSY\') during undo.\nKeywords: confirm tracker import, import staged tasks, commit csv rows. Example requests: "go ahead and import those previewed tracker rows"; "confirm the CSV task import".',
    input: trackerConfirmInput, output: jsonOutput, risk: 'external',
    riskFor: (_, caller) => caller.actor === 'user' ? 'bulk' : 'external',
    approvalBinding: revisionBinding('1', 'task.confirmTracker', trackerConfirmInput, (input, caller) => tracker.review(staged(input, caller)).revision),
    approvalDetails: (input, caller) => tracker.review(staged(input, caller)),
    apply: (input, caller) => tracker.confirm(staged(input, caller)),
  }));
}

export function registerTaskReferences<C extends TaskCommandCaller>(ports: Ports<C>) {
  registerReferences(ports);
  registerTrackerCommands(ports);
}
