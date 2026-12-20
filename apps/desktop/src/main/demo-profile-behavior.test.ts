import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { it } from 'node:test';
import { demoDate, seedArchive, seedWork } from '../../scripts/demo/profile.ts';
import { createPhoneRunStore } from './composition/bridges/chat-adapters.ts';

const now = new Date(2031, 4, 15, 12);
const date = (offset: number) => demoDate(now, offset);
const tree = {
  work: 'work', archive: 'archive', docs: 'docs', sheets: 'sheets', leases: 'leases',
  pdfs: 'pdfs', media: 'media', handoff: 'handoff',
};

function filePorts() {
  const created: Array<{ name: string; parentId: string }> = [];
  const files: Array<{ name: string; content: string; tags?: string[] }> = [];
  const placements: Array<{ keys: string[]; folder: string; position?: number | null }> = [];
  const ports = {
    folders: {
      create(input: { name: string; parentId: string }) {
        created.push(input);
        return { id: input.parentId + '/' + input.name };
      },
      place(keys: string[], folder: string, position?: number | null) {
        placements.push({ keys, folder, position });
      },
    },
    async saveFile(name: string, content: Buffer, tags?: string[]) {
      files.push({ name, content: content.toString('utf8'), tags });
      return { id: String(files.length), name };
    },
  };
  return { ports, created, files, placements };
}

it('seeds earlier and current archive periods with dated shifts, a combined index and separate handoffs', async () => {
  const { ports, created, files, placements } = filePorts();
  const total = await seedArchive(ports as unknown as Parameters<typeof seedArchive>[0], tree, date);

  assert.equal(total, 317);
  assert.equal(files.length, total);
  assert.equal(created.length, 19);
  assert.deepEqual(created.slice(0, 4), [
    { name: 'Archive Index', parentId: 'archive' },
    { name: 'Field Logs', parentId: 'archive' },
    { name: 'Earlier Shifts', parentId: 'archive/Field Logs' },
    { name: 'Current Pilot', parentId: 'archive/Field Logs' },
  ]);
  assert.deepEqual([0, 25, 26, 51].map((index) => files[index]?.name),
    [-51, -26, -25, 0].map((offset) => `Tide window · ${date(offset)}.txt`));
  assert.deepEqual(files[0]?.tags, ['demo', 'field logs']);
  assert.match(files[0]?.content ?? '', /^Shift: Morning$/mu);
  assert.match(files[1]?.content ?? '', /^Shift: Afternoon$/mu);
  assert.deepEqual(placements.slice(0, 12).map(({ keys }) => keys.length), Array(12).fill(26));
  assert.deepEqual(placements[12], {
    keys: placements.slice(0, 12).flatMap(({ keys }) => keys), folder: 'archive/Archive Index', position: null,
  });
  assert.deepEqual(placements.slice(13).map(({ keys, folder }) => [keys.length, folder]), Array.from({ length: 5 }, () => [1, 'handoff']));
  const handoff = files[312];
  assert.ok(handoff);
  assert.equal(handoff.name, 'East Ramp access notes.txt');
  assert.match(handoff.content, /Move into the packet after the East Ramp check\./u);
});

type WorkPorts = Parameters<typeof seedWork>[0];
type CreateTask = Parameters<WorkPorts['tasks']['create']>[0];
type ProposeReview = Parameters<WorkPorts['review']['propose']>[0];

it('seeds due-today tasks, sourced decisions and relay runs with their distinct attachment and failure states', async (test) => {
  const { ports, files, placements } = filePorts();
  const db = new DatabaseSync(':memory:');
  test.after(() => db.close());
  const phone = createPhoneRunStore({ db, changed: () => {} });
  const tasks: CreateTask[] = [];
  const reviews: ProposeReview[] = [];
  const app = {
    ...ports,
    tasks: { create(input: CreateTask) { tasks.push(input); } },
    review: { propose(input: ProposeReview) { reviews.push(input); } },
  } as unknown as WorkPorts;
  await seedWork(app, phone, tree, date, now, 'scan-1');

  assert.equal(tasks.length, 120);
  assert.deepEqual(tasks.slice(0, 4).map(({ input }) => input.due), [date(0), date(0), date(-2), date(-1)]);
  assert.deepEqual(tasks.slice(0, 5).map(({ input }) => input.status), ['new', 'in-progress', 'waiting-on-you', 'done', 'follow-up']);
  assert.deepEqual(tasks.slice(0, 3).map(({ input }) => input.priority), ['high', 'normal', 'low']);
  assert.ok(tasks.every(({ actor }) => actor === 'user'));
  assert.equal(files[0]?.name, 'Moonpool Shift Handoff Minutes.txt');
  assert.deepEqual(placements, [{ keys: ['library:1'], folder: 'handoff', position: undefined }]);
  assert.equal(reviews.length, 1);
  assert.deepEqual(reviews[0]?.source, { kind: 'library', id: '1' });
  assert.equal(reviews[0]?.items.length, 4);
  assert.deepEqual(tasks.slice(110).map(({ input }) => input.typeId), Array(10).fill('meeting-decision'));
  const lines = files[0]?.content.split('\n') ?? [];
  assert.deepEqual(tasks.slice(110).map(({ input }) => input.fields?.['source-quote']), lines.slice(7, 17));

  const runs = phone.list().runs.reverse().map(({ id }) => phone.detail(id));
  assert.deepEqual(runs.map(({ status, files }) => [status, files.map(({ id }) => id)]), [
    ['completed', ['1']], ['completed', ['1', 'scan-1']], ['completed', ['1']], ['failed', ['1']],
  ]);
  assert.equal(runs[3]?.result, 'The training relay was offline.');
  assert.equal(runs[1]?.result, 'The handoff notes are attached for the next shift lead.');
});
