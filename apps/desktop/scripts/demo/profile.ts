import { desktopTaskPluginId } from '@difm/tasks';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { migrateSkillGroups } from '../../src/main/composition/bridges/extensions-adapters.ts';
import { migrateTaskEventLinks } from '../../src/main/composition/bridges/goals-storage.ts';
import { legacyDocumentSource } from '@difm/contracts';
import { bindOfficeDocuments } from '../../src/main/composition/bridges/office-documents.ts';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CalendarRefusal } from '@difm/contracts/calendar';
import { CommandRegistry } from '@difm/commands';
import { createDesktopNotes } from '@difm/notes-office';
import { createDocuments, createLimitedNotes, createSqliteNotesStorage, documentLibrarySchemaV1, migrateStickies, notesSchemaV1 } from '../../src/main/composition/bridges/notes-office.ts';
import { createMemory, createSqliteMemoryStorage, migrateMemory } from '@difm/memory';
import { createNodePdf } from '@jini-ai/office/pdf/pdfjs-node';
import { createScheduler } from '@difm/scheduler';
import { createSqliteSchedulerStore, migrateScheduler } from '@difm/scheduler/sqlite';
import type { DatabaseSync } from 'node:sqlite';
import {
  actionItemsSchemaV1, migrateActionItemKinds, createActionReview, desktopTaskState,
  todoDefinition, createTaskService,
} from '../../src/main/composition/bridges/tasks-persistence.ts';
import { createAppValues } from '../../src/main/app-values.ts';
import { createViewStore } from '../../src/main/composition/bridges/views-storage.ts';
import { registerSavedCharts } from '../../src/main/saved-charts.ts';
import { createToolActivity, createTrashService, liveRecord } from '../../src/main/composition/bridges/admin-storage.ts';
import { command, userCall, type CommandCaller } from '../../src/main/commands/service.ts';
import { openDesktopDatabase } from '../../src/main/desktop-database.ts';
import { migrateAppStorage } from '../../src/main/app-storage-migrations.ts';
import { startDesktopLibrary } from '../../src/main/composition/bridges/library-resources.ts';
import { migrateDesktopNotificationSources } from '../../src/main/composition/bridges/messaging-resources.ts';
import { createPhoneRunStore } from '../../src/main/composition/bridges/chat-adapters.ts';
import { createPluginLayers, createPluginPackages, createPluginRegistry } from '../../src/main/composition/bridges/extensions-adapters.ts';
import { bindPluginTaskData } from '../../src/main/plugins/task-contributions.ts';
import { sqliteClient, sqliteTransaction } from '../../src/main/sqlite-client.ts';
import { createPdfSigning, openSlideDecks as createDeckStore } from '../../src/main/composition/slices/documents.ts';
import { bindEmbeddedEditors } from '../../src/main/views/embedded.ts';
import { openDesktopFileFolders } from '../../src/main/composition/bridges/library-files-storage.ts';
import { deckCreate, type DeckTheme, type SlideContent } from '../../src/contracts/slides.ts';
import { taskCreateInput, type TaskStatus } from '../../src/contracts/tasks.ts';
import { scheduleInput } from '../../src/contracts/schedules.ts';
import { archiveGroups, budget, budgetRows, cooperative, crm, crmRows, documentBody, documentTopics, handoffFiles, people, smallSheets, taskActions, taskProjects } from './content.ts';
import { actionSource, audioCue, audioNames, pdfSamples, siteMap } from './files.ts';

const changed = () => {};
const assets = [
  { name: 'Moonpool pilot site map.png', heading: 'Moonpool Pilot Site', accent: '#31665e' },
  { name: 'East Ramp access map.png', heading: 'East Ramp Arrival', accent: '#9d563e' },
  { name: 'Dry Store pickup map.png', heading: 'Dry Store Pick-up', accent: '#535a91' },
];

export function demoDate(now: Date, offset: number) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function services(userData: string, db: DatabaseSync, file: string) {
  const trash = createTrashService({ db, changed, retention: () => 'never' });
  const registry = createPluginRegistry({ db });
  await migrateTaskEventLinks({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
  const tasks = createTaskService({ db, changed, pluginState: ({ id }) =>
    id === desktopTaskPluginId ? desktopTaskState : registry.get({ id }) });
  tasks.types.register({ pluginId: desktopTaskPluginId, definitions: [todoDefinition] });
  await migrateSkillGroups({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
  const packages = createPluginPackages({
    db, registry, userData, bundledDir: path.resolve(import.meta.dirname, '../../dist/agent-plugins'),
    layers: createPluginLayers({ db, trash, changed }), taskData: bindPluginTaskData({ db, tasks, registry, trash }), trash, changed,
  });
  await packages.ready;
  for (const id of ['action-items', 'meetings', 'page-builder']) await packages.toggle({ id, enabled: true });

  const transaction = ({ work }: { work: () => void }) => db.isTransaction ? work() : sqliteTransaction({ db, work });
  transaction({ work: () => {
    db.exec(notesSchemaV1 + documentLibrarySchemaV1 + actionItemsSchemaV1);
  migrateStickies(sqliteClient({ db, file }));
    migrateActionItemKinds(db);
    migrateMemory({ db });
  } });
  const { library, files, pdf, sheets } = await startDesktopLibrary({
    db, file, userData, changed, vision: { engine: () => null, start: async () => { throw new Error('Demo seed never runs OCR.'); } },
  });
  const notes = createDesktopNotes({
    notes: createLimitedNotes({ storage: createSqliteNotesStorage({ db: sqliteClient({ db, file }), transaction, live: (id) => liveRecord('note', id) }), now: Date.now, newId: randomUUID }),
    documents: createDocuments({ db, newId: randomUUID }), pdfs: pdf, tasks, changed,
    moveToTrash: (kind, id, caller) => { trash.move(kind, [id], caller); },
    isLegacyDocument: (id) => library.get({ id })?.source === legacyDocumentSource,
  });
  const folders = await openDesktopFileFolders({ db, file, changed, trash });
  const views = createViewStore({ db, trash, changed });
  return {
    tasks, folders, views, pdf, library, trash,
    store: bindEmbeddedEditors({ db, store: views, library, files, notes, officeDocuments: bindOfficeDocuments(sheets), changed }),
    saveFile: (name: string, bytes: Uint8Array, tags: string[] = ['demo']) => library.save({
      name, source: 'import', tags, shared: true, stage: (input) => files.stageBytes({ ...input, bytes }),
    }),
    signing: createPdfSigning({ db, library: pdf, api: createNodePdf(), changed }),
    review: createActionReview({ db, tasks, newId: randomUUID, changed, trash }),
    memory: createMemory({ storage: createSqliteMemoryStorage({ db }), now: Date.now, newId: randomUUID }),
    decks: createDeckStore({ db, changed }),
  };
}

type Services = Awaited<ReturnType<typeof services>>;
type DateFor = (offset: number) => string;
type FolderTree = ReturnType<typeof createArchive>;

function createArchive({ folders }: Services) {
  const root = folders.create({ name: 'DEMO · Lantern Kelp Cooperative' }).id;
  const work = folders.create({ name: 'Pilot Workspace', parentId: root }).id;
  const archive = folders.create({ name: 'Seasonal Archive', parentId: root }).id;
  const create = (name: string) => folders.create({ name, parentId: work }).id;
  const docs = create('Planning & Operations');
  return { work, archive, docs, sheets: create('Budgets & Rosters'), leases: create('Leases'), pdfs: create('Forms & Receipts'),
    media: create('Media Desk'), handoff: create('Incoming Handoff') };
}

async function seedMedia({ saveFile, folders }: Services, tree: FolderTree) {
  const images = await Promise.all(assets.map(async (asset) => {
    const png = await siteMap(asset);
    return { item: await saveFile(asset.name, png, ['demo', 'site-map']), png };
  }));
  const audio = await Promise.all(audioNames.map((name, index) => saveFile(name, audioCue(index), ['demo', 'audio-cue'])));
  folders.place([...images.map(({ item }) => item), ...audio].map(({ id }) => `library:${id}`), tree.media);
  return images;
}

async function seedEditors({ store, folders }: Services, tree: FolderTree, image: Buffer, date: DateFor) {
  const docs: Record<string, string> = {};
  for (const [index, [title]] of documentTopics.entries()) {
    const item = await store.officeRequest({ type: 'create', kind: 'Document', title, quickNote: index === 0 });
    if (!item || Array.isArray(item)) throw new Error(title);
    const { id } = item;
    await store.request({ type: 'editorPatch', id, revision: 1, patch: { op: 'doc.edit', html: documentBody(index, image.toString('base64'), date) } });
    folders.place([`office:${id}`], tree.docs);
    docs[title] = id;
  }
  const sheets: Record<string, string> = {};
  for (const { title, rows } of [{ title: budget, rows: budgetRows }, { title: crm, rows: crmRows(date) }, ...smallSheets]) {
    const item = await store.officeRequest({ type: 'create', kind: 'Spreadsheet', title });
    if (!item || Array.isArray(item)) throw new Error(title);
    const { id } = item;
    let revision = 1;
    for (let index = 0; index < rows.length; index += 500) {
      ({ revision } = await store.execute({ address: { id }, revision, patch: { op: 'sheet.add_rows', values: rows.slice(index, index + 500) } }));
    }
    if (title === budget) {
      ({ revision } = await store.execute({ address: { id }, revision, patch: { op: 'sheet.format', range: 'B2:B10', format: 'currency', currency: 'USD' } }));
      await store.execute({ address: { id }, revision, patch: { op: 'sheet.add_chart', style: 'bar', title: 'Pilot spending by category', range: 'A1:B7' } });
    }
    folders.place([`office:${id}`], tree.sheets);
    sheets[title] = id;
  }
  return { docs, sheets };
}

async function seedPdfs({ pdf, signing, library, folders }: Services, tree: FolderTree) {
  const pdfs: Record<string, string> = {};
  for (const sample of await pdfSamples()) {
    const [item] = await pdf.add({ files: [sample], status: 'local' });
    if (!item) throw new Error(sample.name);
    const { id } = item;
    const lease = /lease/i.test(sample.name);
    await library.share({ id, shared: true });
    await library.tags({ id, tags: ['demo', lease ? 'property' : 'operations'] });
    folders.place([`library:${id}`], lease ? tree.leases : tree.pdfs);
    pdfs[sample.name] = id;
  }
  const id = pdfs['Moonpool Studio Lease.pdf']!;
  await signing.update({ id, revision: 0, change: { action: 'add', fields: [
    { page: 3, kind: 'signature', signer: people[0]!, required: true, x: .187, y: .631, width: .248, height: .054 },
    { page: 3, kind: 'date', signer: people[0]!, required: true, x: .552, y: .631, width: .248, height: .054 },
  ] } });
  return pdfs;
}

async function seedArchivePeriod(saveFile: Services['saveFile'], [group, prefix, detail]: (typeof archiveGroups)[number], period: string, date: DateFor) {
  const keys: string[] = [];
  for (let index = 1; index <= 26; index++) {
    const stamp = date(period === 'Earlier Shifts' ? index - 52 : index - 26);
    const filename = `${prefix} · ${stamp}.txt`;
    const text = `${filename}\n${cooperative.toUpperCase()} · FICTIONAL DEMO\n\n${detail}\nLead: ${people[index % people.length]}\nStation: ${['East Ramp', 'Welcome Desk', 'Dry Store'][index % 3]}\nShift: ${index % 2 ? 'Morning' : 'Afternoon'}\nNext review: ${date(index % 12)}.\n`;
    const item = await saveFile(filename, Buffer.from(text), ['demo', group.toLowerCase()]);
    keys.push(`library:${item.id}`);
  }
  return keys;
}

async function seedArchive({ saveFile, folders }: Services, tree: FolderTree, date: DateFor) {
  const indexFolder = folders.create({ name: 'Archive Index', parentId: tree.archive }).id;
  const archiveKeys: string[] = [];
  for (const archiveGroup of archiveGroups) {
    const [group] = archiveGroup;
    const parentId = folders.create({ name: group, parentId: tree.archive }).id;
    for (const period of ['Earlier Shifts', 'Current Pilot']) {
      const folderId = folders.create({ name: period, parentId }).id;
      const keys = await seedArchivePeriod(saveFile, archiveGroup, period, date);
      folders.place(keys, folderId);
      archiveKeys.push(...keys);
    }
  }
  folders.place(archiveKeys, indexFolder, null);
  for (const [index, name] of handoffFiles.entries()) {
    const item = await saveFile(name, Buffer.from(`${name}\nFICTIONAL DEMO · ${cooperative}\nLead: ${people[index % people.length]}\nMove into the packet after the East Ramp check.\n`));
    folders.place([`library:${item.id}`], tree.handoff);
  }
  return archiveKeys.length + handoffFiles.length;
}

function seedDecks({ decks }: Services, imageIds: string[]) {
  const formats: [string, DeckTheme, number][] = [
    ['Lantern Kelp Pilot Briefing', 'fern', 8], ['Moonpool Volunteer Orientation', 'paper', 12],
    ['Tideglass Board Review', 'midnight', 20], ['East Ramp Access Walkthrough', 'terracotta', 6],
    ['Dry Store Training', 'fern', 10], ['Cooperative Closeout', 'paper', 5],
  ];
  const titles = ['Pilot scope', 'East Ramp arrival', 'Crew handoff', 'Equipment and lanes', 'Crate reconciliation', 'Wet-weather backup',
    'Volunteer accessibility', 'Day-of communications', 'Check-in and signage', 'Shift coverage', 'Outreach timeline', 'Desk register',
    'Reserve inventory', 'Room booking', 'Change log', 'Gate inspection', 'Supply risks', 'Budget ceiling', 'Closing decisions'];
  return Object.fromEntries(formats.map(([title, theme, count], deckIndex) => {
    const slides: SlideContent[] = [{ title, layout: 'title', subtitle: `${cooperative} · Training sample`, notes: 'All entities and records are fictional.' }];
    for (const [index, heading] of titles.slice(0, count - 1).entries()) {
      const notes = `Ask ${people[index % people.length]} to confirm the ${heading.toLowerCase()} handoff at the welcome desk.`;
      if (index === 1) slides.push({ title: heading, notes, layout: 'image', image: {
        reference: `LIB:${imageIds[deckIndex % imageIds.length]}`, alt: 'Map showing the East Ramp and the welcome desk',
      } });
      else if (index % 4 === 2) slides.push({ title: heading, notes, layout: 'two-column', left: { heading: 'Before arrival', text: 'Check the room booking and update the desk board.' },
        right: { heading: 'At close', text: 'Log exceptions in the Pilot Workspace and brief the next shift lead.' } });
      else slides.push({ title: heading, notes, layout: 'bullets', bullets: [
        `Confirm ${heading.toLowerCase()} with the shift lead.`, 'Keep the east access route clear.', 'Record changes before the 18:00 desk close.',
      ] });
    }
    return [title, decks.create(deckCreate.parse({ title, theme, slides })).id];
  }));
}

function seedPhoneRuns(phone: ReturnType<typeof createPhoneRunStore>, now: Date, minutes: { id: string; name: string }, scanId: string) {
  for (const [index, title] of ['Moonpool route question', 'Lantern crate count from the desk', 'Tideglass accessibility update', 'East Ramp gate change'].entries()) {
    const id = randomUUID();
    phone.create({ id, title, at: now.getTime() - (index + 1) * 215_000, pairingId: 'demo-desk-relay', thread: 'demo-moonpool-thread',
      channel: 'Moonpool Demo Desk', prompt: `Check the notes for ${title.toLowerCase()} before the next shift.` });
    phone.activity(id, 'Demo relay', 'Sample request received from the fictional Moonpool desk.');
    phone.file(id, minutes.id, minutes.name);
    if (index === 1) phone.file(id, scanId, 'Moonpool Receiving Scan.pdf');
    phone.finish(id, index === 3 ? 'failed' : 'completed', index === 3 ? 'The training relay was offline.' : 'The handoff notes are attached for the next shift lead.');
  }
}

async function seedWork({ saveFile, tasks, review, folders }: Services, phone: ReturnType<typeof createPhoneRunStore>, tree: FolderTree, date: DateFor, now: Date, scanId: string) {
  const priorities = ['high', 'normal', 'low'] as const;
  const statuses: TaskStatus[] = ['new', 'in-progress', 'waiting-on-you', 'done', 'follow-up'];
  for (let index = 0; index < 110; index++) {
    const title = `${taskActions[index % taskActions.length]} ${taskProjects[Math.floor(index / taskActions.length)]}`;
    const input = taskCreateInput.parse({ title, typeId: 'to-do', status: statuses[index % statuses.length],
      priority: priorities[index % priorities.length], due: date(index === 0 ? 0 : index === 1 ? 0 : 1 + (index % 33) - 5),
      fields: { owner: people[index % people.length] } });
    tasks.create({ input, actor: 'user' });
  }
  const items = actionSource(date);
  const name = 'Moonpool Shift Handoff Minutes.txt';
  const decisions = taskProjects.slice(0, 10).map((meeting, index) => ({
    title: `Record the access plan for ${meeting}`,
    quote: `The shift leads agreed to post ${meeting}'s entry instructions at the welcome desk before ${date(index - 2)}.`,
  }));
  const lines = ['FICTIONAL DEMO · ' + cooperative, 'Shift handoff commitments', ...items.map(({ quote }) => quote),
    'Recorded decisions', ...decisions.map(({ quote }) => quote)];
  const minutes = await saveFile(name, Buffer.from(lines.join('\n') + '\n'));
  folders.place([`library:${minutes.id}`], tree.handoff);
  review.propose({ source: { kind: 'library', id: minutes.id }, sourceTitle: name, items });
  for (const [index, { title, quote }] of decisions.entries()) {
    tasks.create({ actor: 'user', input: taskCreateInput.parse({ title, typeId: 'meeting-decision',
      fields: { meeting: 'Moonpool Shift Handoff', 'source-reference': `LIB:${minutes.id}`, 'source-location': `Line ${items.length + 4 + index}`,
        'source-quote': quote } }) });
  }
  seedPhoneRuns(phone, now, minutes, scanId);
}

async function seedSchedules(db: DatabaseSync, now: Date) {
  migrateScheduler({ db });
  migrateDesktopNotificationSources({ db });
  const store = createSqliteSchedulerStore({ db });
  const scheduler = createScheduler({ ports: { store, now: () => now.getTime(), newId: randomUUID, changed,
    // Seeding persists paused records. No timers or external jobs run in this process.
    after: () => () => {}, run: async () => { throw new Error('Demo seed does not run schedules.'); }, reportError: ({ error }) => { throw error; },
  } });
  try {
    for (const [name, text, timing] of [
      ['Moonpool desk opening', 'Set out the Moonpool materials at the welcome desk.', { kind: 'weekdays', time: '08:30' }],
      ['East Ramp weekly audit', 'Check dusk lighting and replace the ramp map if needed.', { kind: 'weekly', time: '16:15', weekday: 3 }],
      ['Dry Store closeout', 'Count returned and damaged lantern crates.', { kind: 'daily', time: '17:45' }],
      ['Pilot crate pickup', 'Check that the pickup confirmation reached the desk.', { kind: 'once', at: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6, 9).getTime() }],
    ] as const) {
      const schedule = scheduler.save({ input: scheduleInput.parse({ name, timing, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        enabled: false, catchUp: false, job: { kind: 'model-free', handler: 'reminder', input: { text } },
        delivery: { kind: 'desktop' }, limits: { timeMs: 60_000, tokens: 0, costMicros: 0 },
      }) });
      if (name === 'East Ramp weekly audit') {
        const at = now.getTime() - 25 * 60_000;
        const run = { id: randomUUID(), scheduleId: schedule.id, trigger: 'manual' as const, slotAt: null, startedAt: at - 3_000,
          finishedAt: null, status: 'running' as const, summary: '', entries: [], usage: { tokens: 0, costMicros: 0 } };
        store.begin({ run, scheduleName: name });
        store.finish({ run: { ...run, finishedAt: at, status: 'failed', summary: 'The training desk did not return the lighting checklist.' } });
      }
    }
  } finally { await scheduler.close(); }
}

function seedViews({ memory, views }: Services) {
  const pinned = memory.create({ kind: 'preference', text: 'Lantern Kelp pilot briefs should use a short decision summary followed by owners and deadlines.' });
  memory.pin({ ...pinned, pinned: true });
  memory.create({ kind: 'fact', text: 'The fictional Moonpool pilot uses 24 reusable lantern crates.' });
  memory.create({ kind: 'instruction', text: 'Use example.invalid addresses for all Lantern Kelp demo contacts.' });
  memory.create({ kind: 'preference', text: 'Use ISO dates in the volunteer roster.' });
  memory.propose({ runId: 'demo-handoff', draft: { kind: 'fact', text: 'The Moonpool welcome desk closes at 18:00.' } });
  memory.propose({ runId: 'demo-handoff', draft: { kind: 'preference', text: 'Print the East Ramp map in large type for check-in.' } });
  const live = views.create({ saved: true, pinned: true, draft: {
    spec: { title: 'Moonpool Desk Queue', root: 'queue', nodes: [{ id: 'queue', component: 'DataTable', props: { title: 'Open desk To-dos', columns: ['Task', 'Due date'] } }] },
    bindings: [{ node: 'queue', slot: 'rows', source: { kind: 'query', command: 'tasks.list', args: {
      typeId: 'to-do', query: 'Moonpool pilot', status: 'open', sort: 'due-asc', format: 'table', fields: ['title', 'due-date'],
    } }, refresh: { mode: 'onOpen' }, select: ['rows'] }], params: {},
  } });
  const checklist = views.create({ saved: true, draft: {
    spec: { title: 'East Ramp Readiness', root: 'ramp', nodes: [{ id: 'ramp', component: 'Checklist', props: {
      items: [{ label: 'Print the large-type arrival map', checked: true }, { label: 'Set out the spare lamp', checked: false }],
    } }] }, bindings: [], params: {},
  } });
  return { 'Moonpool Desk Queue': live.id, 'East Ramp Readiness': checklist.id };
}

async function seedStudioAndActivity(db: DatabaseSync, { folders, views }: Services) {
  const retired = folders.create({ name: 'Retired Moonpool Checklists' });
  folders.remove([retired.id], { actor: 'system', turn: 'demo-seed' });
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: changed, approve: async () => false });
  registerSavedCharts({ db, views, changed, newId: randomUUID }, registry);
  await registry.invoke('visualization.save', { chart: { title: 'Desk Check-ins by Shift', style: 'bar',
    series: 'Visitors', rows: [{ name: 'Morning', value: 18 }, { name: 'Afternoon', value: 26 }] } }, userCall());

  const activity = createToolActivity(db);
  const attempt = activity.begin({ runId: 'demo-review', principal: 'desktop-operator', agent: 'codex',
    tool: 'view.list', source: 'command', input: {}, descriptor: { id: 'view.list', readOnly: true } });
  activity.finish(attempt, 'completed', 24);
}

// Seeds the bundled local Calendar through its own calendar.create command, like the app does.
// Without the optional Calendar plugin bundle the profile simply has no events.
async function seedCalendar(db: DatabaseSync, file: string, now: Date, { trash }: Services) {
  const entry = path.resolve(import.meta.dirname, '../../dist/agent-plugins/difm-calendar/index.mjs');
  if (!existsSync(entry)) return 0;
  const plugin = await import(pathToFileURL(entry).href) as { mountCalendar(ports: unknown): Promise<unknown> };
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: changed, approve: async () => false });
  const noop = () => {};
  await plugin.mountCalendar({
    db, registry, command, client: sqliteClient({ db, file }), changed, show: noop,
    refuse: (code: ConstructorParameters<typeof CalendarRefusal>[0]) => new CalendarRefusal(code),
    stale: () => new Error('The demo seed never undoes Calendar writes.'),
    local: { tasks: () => [], schedules: () => [], recurrence: () => [], report: noop },
    trash,
  });
  let count = 0;
  const create = async (title: string, start: string, end: string, location: string) => {
    await registry.invoke('calendar.create', { title, start, end, location, notes: 'Fictional Lantern Kelp training calendar.' }, userCall());
    count++;
  };
  const at = (offset: number, hour: number, minute = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute).toISOString();
  const date = (offset: number) => demoDate(now, offset);
  await create('Moonpool gate handoff', at(0, 15), at(0, 15, 30), 'East Ramp');
  await create('Moonpool desk opening', at(0, 9), at(0, 9, 25), 'Welcome Desk');
  await create('Crate pickup', at(2, 11), at(2, 11, 45), 'Dry Store');
  await create('East Ramp maintenance hold', date(4), date(6), 'Moonpool Quay');
  const nextMon = (8 - now.getDay()) % 7;
  const nextThu = (11 - now.getDay()) % 7;
  // Local Calendar also needs individual events at their local start times. The old fixture had the same constraint:
  /* The app consumes single-event instances from Google. Materialize the repeating meetings
   * in the fixture provider across the surrounding weeks at their local start times. */
  for (let week = -4; week <= 8; week++) {
    const mon = nextMon + week * 7;
    const thu = nextThu + week * 7;
    await create('Lantern Kelp weekly operations', at(mon, 10), at(mon, 10, 40), 'Moonpool Field Room');
    await create('East Ramp accessibility check-in', at(thu, 14), at(thu, 14, 30), 'East Ramp');
  }
  return count;
}

export async function populateDemoProfile(userData: string, now: Date) {
  const { db, file } = openDesktopDatabase({ userData, name: 'app.db' });
  try {
    await migrateAppStorage({ db, file });
    const app = await services(userData, db, file);
    const date = (offset: number) => demoDate(now, offset);
    const tree = createArchive(app);
    const images = await seedMedia(app, tree);
    const { docs, sheets } = await seedEditors(app, tree, images[0]!.png, date);
    const pdfs = await seedPdfs(app, tree);
    const archiveFiles = await seedArchive(app, tree, date);
    const decks = seedDecks(app, images.map(({ item }) => item.id));
    const chats = openDesktopDatabase({ userData, name: 'chats.db' }).db;
    try { await seedWork(app, createPhoneRunStore({ db: chats, changed }), tree, date, now, pdfs['Moonpool Receiving Scan.pdf']!); }
    finally { chats.close(); }
    await seedSchedules(db, now);
    const views = seedViews(app);
    await seedStudioAndActivity(db, app);
    const calendarEvents = await seedCalendar(db, file, now, app);
    createAppValues({ db }).set({ key: 'workspace-setup-complete', value: true });
    const media = Object.fromEntries(images.map(({ item }) => [item.name, item.id]));
    return { docs, sheets, pdfs, decks, views, media, archiveFiles, calendarEvents };
  } finally { db.close(); }
}

export { seedArchive, seedWork };
