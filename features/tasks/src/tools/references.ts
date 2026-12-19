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
function registerReferences<C extends TaskCommandCaller>({ registry, tasks }: Pick<Ports<C>, 'registry' | 'tasks'>) {
  const command = defineCommand<C>();
  const typeAccess = (typeId: string | undefined, caller: C) => {
    if (typeId && caller.actor === 'agent') tasks.types.requireEnabled({ id: typeId });
  };
  registry.register(command({ output: jsonOutput, id: 'task.references', description: 'List reusable answers, user facts with provenance, or site notes. Filter by task type, kind or text. For chat, the default limit is 100 per kind.',
    input: referenceInput, risk: 'read', apply: (input, caller) => {
      typeAccess(input.typeId, caller);
      return readReferences(tasks, input, caller);
    } }));
  registry.register(command({ output: jsonOutput, id: 'task.saveReference', description: 'Save a reusable answer, user fact with source, or domain note. Fact writes require user confirmation of the exact value and source.',
    input: referenceWriteInput, risk: 'local-reversible',
    riskFor: (input, caller) => input.kind === 'fact' && caller.actor === 'agent' ? 'external' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'task.saveReference', referenceWriteInput, (input) => input.kind === 'fact'
      ? JSON.stringify(tasks.references.facts().find(({ key }) => key === input.key) ?? null)
      : ''),
    approval: (input) => ({ title: 'Save profile fact', detail: redactSecrets({ input: input.kind === 'fact'
      ? [input.key, input.value, 'Source: ' + input.source].join('\n') : '' }), confirmLabel: 'Save fact' }),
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
  registry.register(command({ output: jsonOutput, id: 'task.previewTracker', description: 'Stage Markdown or CSV tracker rows for review. Supply markdown, csv or an authorized LIB: reference. Use task.types to find types supporting import.',
    input: trackerPreviewInput, risk: 'local-reversible', apply: async (input, caller) => {
      const source = 'reference' in input ? await readTracker(input.reference, caller) : input;
      const preview = await tracker.preview({ typeId: input.typeId, source, scope: scope(caller), signal: caller.signal });
      if (caller.actor !== 'agent') return preview;
      const { token: previewId, ...rows } = preview;
      return { ...redactData(rows), previewId };
    } }));
  registry.register(command({ id: 'task.confirmTracker', description: 'Request confirmation to import the exact staged tracker rows. Use the previewId from a fresh task.previewTracker result in this conversation.',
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
