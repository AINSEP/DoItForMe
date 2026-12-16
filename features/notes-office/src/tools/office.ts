import { CommandRefusal } from '@difm/commands';
import { defineCommand, recordedInverse, withCommandUndo, type Caller, type Command } from '@difm/commands';
import { editorRevision, officeCommand, officeHref, officePanel, officeTarget as target, officeTitle, parseOfficeTarget,
  type OfficeCommand, type OfficeItem, type OfficeKind, type OfficeSession } from '@difm/contracts';
import { z } from 'zod';
import { researchSourcesHint } from './document.js';
import { scopedOfficeCommand, type ChatRun } from './scope.js';

type RunPorts<C extends Caller> = {
  chatRun: ChatRun<C>;
  openOffice(route: string, runId: string): void;
  editors: {
    officeRequest(command: OfficeCommand): Promise<OfficeItem | OfficeItem[]>;
    createDocument(title: string, markdown: string, quickNote?: boolean): OfficeItem;
    officeItem(id: string): OfficeItem;
  };
  officeSession: OfficeSession<AbortSignal>;
  chatForRun(id: string): string | undefined;
  editorScope(runId: string): {
    activeOfficeId?: string;
    liveDocument?: NonNullable<Parameters<OfficeSession<AbortSignal>['open']>[0]['waitForDocument']>;
    activate(page: ReturnType<typeof officePanel>, id: string): void;
  } | undefined;
  undo(kind: OfficeKind): Command<C>;
};

function officeTools<C extends Caller>(ports: RunPorts<C>, kind: OfficeKind) {
  const scopedRecordCommand = scopedOfficeCommand(ports.chatRun);
  const prefix = kind === 'Document' ? 'doc' : 'sheet';
  const reply = (value: OfficeItem) =>
    ({ ...value, officeId: value.id, route: officeHref(value), reference: `OFFICE:${value.id}` });
  const check = (runId: string) => {
    if (!ports.chatForRun(runId)) throw new CommandRefusal('INPUT', 'Office commands require an active chat.');
  };
  return [
    scopedRecordCommand({ id: `${prefix}.list`, risk: 'read', example: { query: 'Budget' },
      input: z.strictObject({ search: z.string().max(240).optional(), query: z.string().max(240).optional().describe('Same as search.'), trash: z.boolean().optional() }),
      description: `List workspace Office ${kind} files by title, with IDs, routes and embed references.`,
      run: async ({ data, runId }) => { check(runId);
        const items = await ports.editors.officeRequest({ type: 'list', kind, search: data.search ?? data.query, trash: data.trash }) as OfficeItem[];
        return items.slice(0, 150).map(reply);
      } }),
    scopedRecordCommand({ id: `${prefix}.create`, inverse: recordedInverse, risk: 'local-reversible', input: z.strictObject({
      title: officeTitle, quickNote: z.boolean().optional(),
      ...(kind === 'Document' && { markdown: z.string().trim().min(1).max(16_000).optional() }),
    }),
      description: kind === 'Document'
        ? 'Create a workspace Office Document. Pass markdown to save the initial content immediately with no pending suggestions, or omit it for a blank document. Returns the officeId and route.' + researchSourcesHint
        : 'Create a blank workspace Office Spreadsheet. Returns the officeId and route.',
      run: async ({ data, runId }) => {
        check(runId);
        const { markdown, ...input } = data;
        const item = typeof markdown === 'string' && kind === 'Document'
          ? ports.editors.createDocument(input.title, markdown, input.quickNote)
          : await ports.editors.officeRequest({ type: 'create', kind, ...input }) as OfficeItem;
        return withCommandUndo(reply(item), async () => { await ports.editors.officeRequest({ type: 'trash', id: item.id, revision: item.revision, trashed: true }); });
      } }),
    scopedRecordCommand({ id: `${prefix}.open`, risk: 'local-reversible', input: officeOnly, example: { id: '00000000-0000-4000-8000-000000000000' },
      description: `Open a workspace Office ${kind} by ID, add it to recent files, and return its full-screen editor route.`,
      run: async ({ data, runId, signal }) => { check(runId);
        const id = officeIdFor(ports, runId, data);
        const active = ports.editors.officeItem(id);
        if (active.kind !== kind || active.trashed) throw new CommandRefusal('INPUT', `Choose an active Office ${kind}.`);
        const item = reply(await ports.editors.officeRequest({ type: 'open', id }) as OfficeItem);
        const scope = ports.editorScope(runId);
        await ports.officeSession.open({
          navigate: () => ports.openOffice(item.route, runId),
          activate: () => scope?.activate(officePanel(kind), id),
          waitForDocument: scope?.liveDocument, documentId: kind === 'Document' ? id : undefined, signal,
        });
        return item;
      } }),
    ...officeChanges(ports, kind, prefix),
    ports.undo(kind),
  ];
}

const officeOnly = target.omit({ node: true });
function officeIdFor(ports: Pick<RunPorts<Caller>, 'editorScope'>, runId: string, input: z.output<typeof officeOnly>) {
  const id = parseOfficeTarget(input).id ?? ports.editorScope(runId)?.activeOfficeId;
  if (!id) throw new CommandRefusal('INPUT', 'Give the Office file ID from doc.list or sheet.list.');
  return id;
}

function officeChanges<C extends Caller>(ports: RunPorts<C>, kind: OfficeKind, prefix: 'doc' | 'sheet') {
  const scopedRecordCommand = scopedOfficeCommand(ports.chatRun);
  const target = officeOnly.extend({ revision: editorRevision });
  function current(runId: string, input: z.output<typeof officeOnly>) {
    if (!ports.chatForRun(runId)) throw new CommandRefusal('INPUT', 'Office commands require an active chat.');
    const id = officeIdFor(ports, runId, input);
    const item = ports.editors.officeItem(id);
    if (item.kind !== kind) throw new CommandRefusal('INPUT', 'Choose an Office item of the same kind.');
    return item;
  }
  return [
    scopedRecordCommand({ id: prefix + '.rename', inverse: recordedInverse, input: target.extend({ title: officeTitle }), risk: 'local-reversible',
      description: 'Rename an Office item at the catalog revision from the list command.',
      run: async ({ runId, data }) => {
        const before = current(runId, data);
        const item = await ports.editors.officeRequest({ type: 'rename', id: before.id, title: data.title, revision: data.revision }) as OfficeItem;
        return withCommandUndo(item, async () => { await ports.editors.officeRequest({ type: 'rename', id: item.id, title: before.title, revision: item.revision }); });
      } }),
    scopedRecordCommand({ id: prefix + '.duplicate', inverse: recordedInverse, input: target, risk: 'local-reversible',
      description: 'Duplicate an Office item at the catalog revision from the list command.',
      run: async ({ runId, data }) => {
        const before = current(runId, data);
        const item = await ports.editors.officeRequest({ type: 'duplicate', id: before.id, revision: data.revision }) as OfficeItem;
        return withCommandUndo(item, async () => { await ports.editors.officeRequest({ type: 'trash', id: item.id, revision: item.revision, trashed: true }); });
      } }),
    scopedRecordCommand({ id: prefix + '.trash', inverse: recordedInverse, input: target.extend({ trashed: z.boolean() }), risk: 'local-reversible',
      description: 'Move an Office item to Trash or restore it. Use the catalog revision from the list command.',
      run: async ({ runId, data }) => {
        const before = current(runId, data);
        const item = await ports.editors.officeRequest({ type: 'trash', id: before.id, trashed: data.trashed, revision: data.revision }) as OfficeItem;
        return withCommandUndo(item, async () => { await ports.editors.officeRequest({ type: 'trash', id: item.id, trashed: before.trashed, revision: item.revision }); });
      } }),
  ];
}

export function officeCatalog<C extends Caller>(ports: RunPorts<C>) {
  return [...officeTools(ports, 'Document'), ...officeTools(ports, 'Spreadsheet')];
}

export function officeRendererCommand<C extends Caller>(apply: (command: OfficeCommand) => Promise<OfficeItem | OfficeItem[]>) {
  const command = defineCommand<C>();
  return command({ id: 'view.office', description: 'View workspace action: office', risk: 'local-reversible',
    input: z.strictObject({ type: z.literal('office'), command: officeCommand }),
    output: z.unknown(), outputSchema: {}, uiOnly: true, apply: (input) => apply(input.command) });
}
