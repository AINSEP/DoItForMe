import assert from 'node:assert/strict';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

// Search-sized excerpts or paraphrases of evals/scenarios/{calendar,settings,trash,pdfs,
// nav-matrix,files,schedules,activity,memory,first-call-commands,docs,sheets,slides,skills}.json
// and the command keyword maps. These are queries, not eval or demo runs.
const cases = [
  ['put this on my calendar', 'calendar.create'],
  ['move Files above Tasks', 'sidebar.move'],
  ['undelete my note', 'trash.restore'],
  ['add a signature field on the last page', 'pdf.add_field'],
  ['open stickies', 'navigation.open'],
  ['open memory', 'navigation.open'],
  ['open task', 'task.open'],
  ['open file', 'files.open'],
  ['open pdf', 'pdf.open'],
  ['search memory', 'memory.search'],
  ['switch to the light theme', 'settings.set'],
  ['reset the sidebar order', 'sidebar.reset'],
  ['show my unread notifications', 'notification.inbox'],
  ['mark notifications read', 'notification.read'],
  ['find what I deleted yesterday', 'trash.list'],
  ['open the latest schedule run', 'schedule.openRun'],
  ['pause this schedule', 'schedule.setPaused'],
  ['what did you change today', 'activity.list'],
  ['undo that last change', 'undo.target'],
  ['find my PDFs', 'pdf.list'],
  ['find signature fields', 'pdf.detect_sign_fields'],
  ['rename this PDF', 'pdf.rename'],
  ['read the signing draft fields', 'pdf.signing_state'],
  ['remove this empty signing field', 'pdf.remove_field'],
  ['create a quick sticky note', 'stickies.create'],
  ['convert this sticky into a to-do', 'stickies.to_todo'],
  ['move the Receipts folder into Taxes', 'files.folder.move'],
  ['append this to my note', 'note.append'],
  ['create a reusable skill from this chat', 'skill.create'],
];

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
test('main chat and side panel rank natural tool searches and keep model responses clean', ['search_tools', 'describe_tool'], async () => {
  const fixture = await createFixture();
  const misses = [];
  const rankings = [];
  try {
    for (const [surface, context] of [
      ['main chat', {}],
      ['side panel', { assistantContext: { page: 'files' } }],
    ]) {
      await fixture.turn(async ({ call }) => {
        const ranks = [];
        for (const [query, id] of cases) {
          const hits = await call('search_tools', { query, limit: 3 });
          assert.ok(Array.isArray(hits) && hits.length <= 3, query);
          const rank = hits.findIndex((hit) => hit.id === id) + 1;
          ranks.push(rank);
          assert.doesNotMatch(JSON.stringify(hits), /\[\[DIFM search\]\]|difmintent|dentist lunch meeting event/u);
          if (rank === 0) misses.push({ surface, query, id, hits: hits.map((hit) => hit.id) });
          if (rank && id === 'navigation.open') assert.match(hits[rank - 1].inputSignature, /page/u);
          if (rank && id === 'note.append') assert.match(hits[rank - 1].inputSignature, /markdown/u);
        }
        rankings.push(ranks.filter((rank) => rank === 1).length / cases.length);
        console.log(`${surface}: top-1 ${ranks.filter((rank) => rank === 1).length}/${cases.length}, top-3 ${ranks.filter(Boolean).length}/${cases.length}`);
        const descriptor = await call('describe_tool', { id: 'calendar.create' });
        assert.doesNotMatch(JSON.stringify(descriptor), /\[\[DIFM search\]\]|dentist lunch meeting event/u);
      }, context);
    }
    assert.deepEqual(misses, []);
    assert.ok(rankings.every((rate) => rate >= 0.93), JSON.stringify(rankings));
  } finally {
    await fixture.close();
  }
});
