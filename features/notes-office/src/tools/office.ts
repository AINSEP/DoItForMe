import { CommandRefusal, revisionBinding, revisionedInverses, StaleInverseError, trashingInverse, trashReview } from '@difm/commands';
import { defineCommand, recordedInverse, withCommandUndo, type Caller, type Command } from '@difm/commands';
import { editorRevision, officeCommand, officeHref, officePanel, officeTarget as target, officeTitle, parseOfficeTarget,
  type OfficeCommand, type OfficeItem, type OfficeKind, type OfficeSession } from '@difm/contracts';
import { z } from 'zod';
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
    assertCurrent(): void;
    activate(page: ReturnType<typeof officePanel>, id: string): void;
  } | undefined;
  undo(kind: 'Document'): Command<C>;
};

function officeInverses<C extends Caller>({ editors }: RunPorts<C>, kind: OfficeKind) {
  const inverse = revisionedInverses((id) => editors.officeItem(id).revision);
  const trash = (item: OfficeItem, before?: OfficeItem) => {
    const trashed = before?.trashed ?? true;
    const undo = inverse(item, before?.revision, async (revision) => {
      const updated = await editors.officeRequest({ type: 'trash', id: item.id, revision, trashed }) as OfficeItem;
      return updated.revision;
    });
    // Undoing a create or a duplicate moves the new item to Trash.
    return trashed ? trashingInverse(`${kind}: ${item.title}`, undo) : undo;
  };
  const rename = (item: OfficeItem, before: OfficeItem) => inverse(item, before.revision, async (revision) => {
    if (editors.officeItem(item.id).title !== item.title) throw new StaleInverseError('This item was renamed since. Its newer title was kept.');
    const updated = await editors.officeRequest({ type: 'rename', id: item.id, revision, title: before.title }) as OfficeItem;
    return updated.revision;
  });
  return { trash, rename };
}

function officeTools<C extends Caller>(ports: RunPorts<C>, kind: OfficeKind, inverses: ReturnType<typeof officeInverses>) {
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
      description: `List workspace Office ${kind} files by title (up to 150) with IDs, revisions, routes, and embed references.\nUse when: Finding an Office ${kind}'s officeId and catalog revision before opening, reading, renaming, duplicating, or trashing it.\nDon't use when: Listing ${kind === 'Document' ? 'spreadsheets — use sheet.list instead; listing plain Markdown notes — use note.list instead' : 'documents — use doc.list instead; reading cell values — use sheet.read_range instead'}.\nArguments: Optional search or query (title substring, max 240 chars) and optional trash (boolean; true lists trashed items).\nReturns: Array of OfficeItem objects with id, officeId, kind, title, quickNote, revision, trashed, updated, opened, route, and reference ("OFFICE:<id>").\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT outside an active chat or on invalid filter fields, or UNAVAILABLE if disabled.\nKeywords: list ${kind.toLowerCase()}s, find office ${kind.toLowerCase()}, ${prefix} files. Examples: "Show my workspace ${kind.toLowerCase()}s"; "Find the ${kind.toLowerCase()} named Budget".`,
      run: async ({ data, runId }) => { check(runId);
        const items = await ports.editors.officeRequest({ type: 'list', kind, search: data.search ?? data.query, trash: data.trash }) as OfficeItem[];
        return items.slice(0, 150).map(reply);
      } }),
    scopedRecordCommand({ id: `${prefix}.create`, inverse: recordedInverse, risk: 'local-reversible', input: z.strictObject({
      title: officeTitle, quickNote: z.boolean().optional(),
      ...(kind === 'Document' && { markdown: z.string().trim().max(16_000).optional() }),
    }),
      description: kind === 'Document'
        ? 'Create a new workspace Office Document, optionally populated immediately from Markdown.\nUse when: Creating a new Office Document from scratch or saving an initial Markdown draft directly without pending suggestions.\nDon\'t use when: Creating a plain Markdown note — use note.create instead; creating a spreadsheet — use sheet.create instead; importing Library files into a doc — use doc.import_files instead.\nArguments: title (required trimmed string, 1-160 chars), optional quickNote (boolean), and optional markdown (trimmed string, up to 16,000 chars; omit it or pass an empty string for a blank document). The app shows the title above the body, so markdown must not start with the title as a heading.\nReturns: Created OfficeItem with id, officeId, title, revision, route, and reference ("OFFICE:<id>").\nSide effects: Creates the Office Document in the workspace and records an undo inverse that moves it to Trash.\nFails when: Throws CommandRefusal with code INPUT outside an active chat or if title/markdown fails validation, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create document, new office doc, draft doc, make document. Examples: "Create a new document called Q2 Plan"; "Start a blank Office doc for my proposal".'
        : 'Create a blank workspace Office Spreadsheet.\nUse when: Starting a new spreadsheet in Office Sheets before writing cells or ranges.\nDon\'t use when: Creating a document — use doc.create instead; opening an existing spreadsheet — use sheet.open instead.\nArguments: title (required trimmed string, 1-160 chars) and optional quickNote (boolean).\nReturns: Created OfficeItem with id, officeId, title, revision, route, and reference ("OFFICE:<id>").\nSide effects: Creates a blank Office Spreadsheet and records an undo inverse that moves it to Trash.\nFails when: Throws CommandRefusal with code INPUT outside an active chat or on invalid title, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: create spreadsheet, new sheet, blank workbook, make excel sheet. Examples: "Create a new spreadsheet called Monthly Budget"; "Start a blank sheet for expense tracking".',
      run: async ({ data, runId }) => {
        check(runId);
        const { markdown, ...input } = data;
        const item = typeof markdown === 'string' && markdown !== '' && kind === 'Document'
          ? ports.editors.createDocument(input.title, markdown, input.quickNote)
          : await ports.editors.officeRequest({ type: 'create', kind, ...input }) as OfficeItem;
        return withCommandUndo(reply(item), inverses.trash(item));
      } }),
    scopedRecordCommand({ id: `${prefix}.open`, risk: 'local-reversible', input: officeOnly, example: { id: '00000000-0000-4000-8000-000000000000' },
      description: `Open a workspace Office ${kind} in its full-screen editor and mark it active for this chat run.\nUse when: Navigating the user to an active Office ${kind} by ID (from ${prefix}.list) or opening it so live editor commands target it.\nDon't use when: Only reading a saved ${kind === 'Document' ? 'document without navigating — use doc.read with id instead; opening a spreadsheet — use sheet.open instead' : 'spreadsheet — check sheet.list first; opening a document — use doc.open instead'}.\nArguments: Optional id or officeId (UUID from ${prefix}.list; omit to reopen the active Office file in scope).\nReturns: OfficeItem with id, officeId, title, revision, route, and reference.\nSide effects: Navigates the workspace to the editor route, adds the file to recent files, and activates it in editor scope.\nFails when: Throws CommandRefusal with code INPUT outside an active chat, if no Office ID is supplied or active, or if the target is trashed or not a ${kind}; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: open ${kind.toLowerCase()}, show ${prefix} editor, navigate to ${kind.toLowerCase()}. Examples: "Open my Budget ${kind.toLowerCase()}"; "Switch to that ${kind.toLowerCase()} in the editor".`,
      run: async ({ data, runId, signal }) => { check(runId);
        const item = await openOfficeRecord(ports, { kind, runId, signal, data });
        return reply(item);
      } }),
    ...officeChanges(ports, kind, prefix, inverses),
    // sheet.undo comes from Jini with the other spreadsheet edits.
    ...(kind === 'Document' ? [ports.undo(kind)] : []),
  ];
}

const officeOnly = target.omit({ node: true });
async function openOfficeRecord<C extends Caller>(ports: RunPorts<C>, { kind, runId, signal, data }: {
  kind: OfficeKind; runId: string; signal: AbortSignal; data: z.output<typeof officeOnly>;
}) {
  const id = officeIdFor(ports, runId, data);
  const active = ports.editors.officeItem(id);
  if (active.kind !== kind || active.trashed) throw new CommandRefusal('INPUT', `Choose an active Office ${kind}.`);
  const scope = ports.editorScope(runId);
  const item = await ports.editors.officeRequest({ type: 'open', id }) as OfficeItem;
  await ports.officeSession.open({
    navigate: () => {
      scope?.assertCurrent();
      ports.openOffice(officeHref(item), runId);
    },
    activate: () => scope?.activate(officePanel(kind), id),
    waitForDocument: scope?.liveDocument, documentId: kind === 'Document' ? id : undefined, signal,
  });
  return item;
}

function officeIdFor(ports: Pick<RunPorts<Caller>, 'editorScope'>, runId: string, input: z.output<typeof officeOnly>) {
  const id = parseOfficeTarget(input).id ?? ports.editorScope(runId)?.activeOfficeId;
  if (!id) throw new CommandRefusal('INPUT', 'Give the Office file ID from doc.list or sheet.list.');
  return id;
}

function officeChanges<C extends Caller>(ports: RunPorts<C>, kind: OfficeKind, prefix: 'doc' | 'sheet', inverses: ReturnType<typeof officeInverses>) {
  const scopedRecordCommand = scopedOfficeCommand(ports.chatRun);
  const target = officeOnly.extend({ revision: editorRevision });
  function current(runId: string, input: z.output<typeof officeOnly>) {
    if (!ports.chatForRun(runId)) throw new CommandRefusal('INPUT', 'Office commands require an active chat.');
    const id = officeIdFor(ports, runId, input);
    const item = ports.editors.officeItem(id);
    if (item.kind !== kind) throw new CommandRefusal('INPUT', 'Choose an Office item of the same kind.');
    return item;
  }
  const trashInput = target.extend({ trashed: z.boolean() });
  const reviewed = (data: z.output<typeof trashInput>, caller: C) => current(ports.chatRun(caller).runId, data);
  return [
    scopedRecordCommand({ id: prefix + '.rename', inverse: recordedInverse, input: target.extend({ title: officeTitle }), risk: 'local-reversible',
      description: `Rename an Office ${kind} at its catalog revision from ${prefix}.list.\nUse when: Changing the title of an existing Office ${kind}.\nDon't use when: Renaming a ${kind === 'Document' ? 'local Markdown note — use note.rename instead; renaming a spreadsheet — use sheet.rename instead' : 'document — use doc.rename instead'}.\nArguments: Optional id or officeId (UUID from ${prefix}.list; defaults to active file), revision (required positive integer from ${prefix}.list), and title (required trimmed string, 1-160 chars).\nReturns: Updated OfficeItem with new title and incremented revision.\nSide effects: Renames the Office ${kind} and records an undo inverse restoring the previous title.\nFails when: Throws CommandRefusal with code INPUT outside an active chat, if no file ID is available, or if the file is not a ${kind}; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: rename ${kind.toLowerCase()}, change ${prefix} title, retitle office file. Examples: "Rename this ${kind.toLowerCase()} to Q4 Summary"; "Change the title of my Budget ${kind.toLowerCase()}".`,
      run: async ({ runId, data }) => {
        const before = current(runId, data);
        const item = await ports.editors.officeRequest({ type: 'rename', id: before.id, title: data.title, revision: data.revision }) as OfficeItem;
        return withCommandUndo(item, inverses.rename(item, before));
      } }),
    scopedRecordCommand({ id: prefix + '.duplicate', inverse: recordedInverse, input: target, risk: 'local-reversible',
      description: `Duplicate an Office ${kind} at its catalog revision from ${prefix}.list.\nUse when: Making an editable copy of an existing Office ${kind}.\nDon't use when: Creating a blank ${kind.toLowerCase()} — use ${prefix}.create instead; duplicating a ${kind === 'Document' ? 'spreadsheet — use sheet.duplicate instead' : 'document — use doc.duplicate instead'}.\nArguments: Optional id or officeId (UUID from ${prefix}.list; defaults to active file) and revision (required positive integer from ${prefix}.list).\nReturns: Newly created duplicate OfficeItem with its own id and revision.\nSide effects: Creates a copy of the Office ${kind} and records an undo inverse that moves the copy to Trash.\nFails when: Throws CommandRefusal with code INPUT outside an active chat, if no file ID is available, or if the file is not a ${kind}; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: duplicate ${kind.toLowerCase()}, copy ${prefix}, clone office file. Examples: "Make a copy of my Q2 ${kind.toLowerCase()}"; "Duplicate this ${kind.toLowerCase()} so I can edit a draft".`,
      run: async ({ runId, data }) => {
        const before = current(runId, data);
        const item = await ports.editors.officeRequest({ type: 'duplicate', id: before.id, revision: data.revision }) as OfficeItem;
        return withCommandUndo(item, inverses.trash(item));
      } }),
    scopedRecordCommand({ id: prefix + '.trash', inverse: recordedInverse, input: trashInput, risk: 'local-reversible',
      // Only a move to Trash by the assistant asks; restoring does not.
      riskFor: ({ trashed }, { actor }) => actor === 'agent' && trashed ? 'destructive' : 'local-reversible',
      approvalBinding: revisionBinding('1', prefix + '.trash', trashInput, (data, caller: C) => {
        const { id, revision, title } = reviewed(data, caller);
        return JSON.stringify([id, revision, title]);
      }),
      approval: (data, caller) => trashReview(kind.toLowerCase(), reviewed(data, caller).title),
      description: `Move an Office ${kind} to Trash (after owner approval in chat) or restore it from Trash at its catalog revision.\nUse when: Trashing an unwanted Office ${kind} (trashed: true) or restoring a trashed Office ${kind} (trashed: false) found with ${prefix}.list.\nDon't use when: Trashing a ${kind === 'Document' ? 'plain Markdown note — use note.remove instead; trashing a spreadsheet — use sheet.trash instead' : 'document — use doc.trash instead'}.\nArguments: Optional id or officeId (UUID from ${prefix}.list; defaults to active file), revision (required positive integer from ${prefix}.list), and trashed (required boolean; true moves to Trash, false restores).\nReturns: Updated OfficeItem with updated trashed flag and revision.\nSide effects: Moves the Office ${kind} to/from Trash and records an undo inverse reversing the change.\nFails when: Throws CommandRefusal with code INPUT outside an active chat, if no file ID is available, or if the file is not a ${kind}; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: trash ${kind.toLowerCase()}, delete ${prefix}, restore office ${kind.toLowerCase()}. Examples: "Move that old ${kind.toLowerCase()} to Trash"; "Restore the deleted Budget ${kind.toLowerCase()}".`,
      run: async ({ runId, data }) => {
        const before = current(runId, data);
        const item = await ports.editors.officeRequest({ type: 'trash', id: before.id, trashed: data.trashed, revision: data.revision }) as OfficeItem;
        return withCommandUndo(item, inverses.trash(item, before));
      } }),
  ];
}

export function officeCatalog<C extends Caller>(ports: RunPorts<C>) {
  return (['Document', 'Spreadsheet'] as const).flatMap((kind) => officeTools(ports, kind, officeInverses(ports, kind)));
}

export function officeRendererCommand<C extends Caller>(apply: (command: OfficeCommand) => Promise<OfficeItem | OfficeItem[]>) {
  const command = defineCommand<C>();
  return command({ id: 'view.office',
    description: 'Dispatch an Office catalog action (list, create, library, open, rename, duplicate, or trash) from the desktop renderer UI.\nUse when: Called by the desktop Office UI to manage Documents and Spreadsheets.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use doc.* or sheet.* commands instead.\nArguments: type ("office") and command (discriminated OfficeCommand union).\nReturns: OfficeItem or OfficeItem[] depending on command.type.\nSide effects: Mutates Office catalog records for create, open, rename, duplicate, and trash; read-only for list and library.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on invalid OfficeCommand, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: office ui action, renderer office catalog, manage office views. Examples: "Run an Office catalog command from the UI"; "Load Office items in the workspace renderer".',
    risk: 'local-reversible',
    input: z.strictObject({ type: z.literal('office'), command: officeCommand }),
    output: z.unknown(), outputSchema: {}, uiOnly: true, apply: (input) => apply(input.command) });
}
