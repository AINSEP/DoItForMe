import assert from 'node:assert/strict';
import { descriptionTail } from '../../apps/desktop/src/main/commands/description-tail.ts';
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
test('compare SQLite and in-memory ranking in both chat layouts', ['search_tools', 'describe_tool'], async () => {
  for (const ranker of ['sqlite', 'memory']) {
    const fixture = await createFixture(undefined, ranker, { ranker });
    try {
      for (const [surface, context] of [
        ['main chat', {}],
        ['side panel', { assistantContext: { page: 'files' } }],
      ]) {
        await fixture.turn(async ({ call, inventory }) => {
          assert.equal((await call('search_tools', { query: 'desktop update download status', limit: 1 }))[0]?.id, 'app.updateState');
          assert.equal((await call('search_tools', { query: 'restart to install downloaded update', limit: 1 }))[0]?.id, 'app.installUpdate');
          const ranks = [];
          for (const [query, id] of cases) {
            const hits = await call('search_tools', { query, limit: 5 });
            assert.ok(Array.isArray(hits) && hits.length <= 5, query);
            const rank = hits.findIndex((hit) => hit.id === id);
            ranks.push(rank === -1 ? Infinity : rank + 1);
            assert.doesNotMatch(JSON.stringify(hits), /\[\[DIFM search\]\]|difmintent|dentist lunch meeting event/u);
            if (rank >= 0 && id === 'navigation.open') assert.match(hits[rank].inputSignature, /page/u);
            if (rank >= 0 && id === 'note.append') assert.match(hits[rank].inputSignature, /markdown/u);
          }
          const [top1, top3, top5] = [1, 3, 5].map((k) => ranks.filter((rank) => rank <= k).length);
          const defaults = await call('search_tools', { query: cases[0][0] });
          console.log(`${ranker} ${surface}: top-1 ${top1}/29, top-3 ${top3}/29, top-5 ${top5}/29, omitted limit ${defaults.length} results`);
          if (ranker === 'sqlite') {
            assert.ok(top1 >= 27 && top3 === 29, `${surface}: ${top1}/29 top-1, ${top3}/29 top-3`);
            const { ranking } = await inventory();
            assert.ok(ranking.described.length > 0);
            assert.deepEqual(ranking.sqlite, ranking.described, 'SQLite has exactly the described command IDs');
          }
          const descriptor = await call('describe_tool', { id: 'calendar.create' });
          assert.doesNotMatch(JSON.stringify(descriptor), /\[\[DIFM search\]\]|dentist lunch meeting event/u);
        }, context);
      }
    } finally { await fixture.close(); }
  }
});

async function findabilityMisses(call, ids) {
  const misses = [];
  const external = [];
  let searched = 0;
  for (const id of ids) {
    const { description = '' } = await call('describe_tool', { id });
    const { phrases } = descriptionTail(description);
    // Another server wrote an mcp__ description, so we cannot require examples in it.
    if (!phrases.length && id.startsWith('mcp__')) external.push(id);
    else if (!phrases.length) misses.push(`${id}: no quoted example requests`);
    for (const query of phrases) {
      const hits = await call('search_tools', { query, limit: 5 });
      const rank = hits.findIndex((hit) => hit.id === id);
      searched += 1;
      if (rank >= 0 && rank < 3) continue;
      const above = (rank === -1 ? hits : hits.slice(0, rank)).map((hit) => hit.id);
      misses.push(`${id} (${rank === -1 ? 'not in top 5' : 'rank ' + (rank + 1)}): "${query}" outranked by ${above.join(', ') || 'nothing (no hits)'}`);
    }
  }
  return { misses, external, searched };
}

test('every findable tool is in the top 3 for its own example phrases', ['search_tools', 'describe_tool'], async () => {
  const fixture = await createFixture(undefined, 'findability', { ranker: 'sqlite' });
  try {
    const ids = await fixture.turn(async ({ inventory }) => (await inventory()).ranking.described);
    assert.ok(ids.length > 100, `Only ${ids.length} tools in the running catalog`);
    const misses = [];
    const external = [];
    let searched = 0;
    // A fixture turn times out after about a minute, so the catalog is searched in batches.
    for (let start = 0; start < ids.length; start += 40) {
      await fixture.turn(async ({ call }) => {
        const batch = await findabilityMisses(call, ids.slice(start, start + 40));
        misses.push(...batch.misses);
        external.push(...batch.external);
        searched += batch.searched;
      });
    }
    console.log(`Findability: ${ids.length} tools, ${searched} phrases, ${misses.length} misses; external tools without examples: ${external.join(', ') || 'none'}`);
    assert.equal(misses.length, 0, `${misses.length} findability misses:\n${misses.join('\n')}`);
  } finally { await fixture.close(); }
});
