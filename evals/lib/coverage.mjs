import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { journeys } from '../../journeys/sections.mjs';
import { DIFM_PANELS } from '../../apps/desktop/src/renderer/nav/panels.ts';
import { createNavModel } from '../../apps/desktop/src/renderer/nav/nav-model.ts';
import { sidebarLayout } from '../../apps/desktop/src/renderer/nav/sidebar-layout.ts';
import { defaultSidebarOrder } from '../../apps/desktop/src/contracts/sidebar.ts';
import { workspacePanels } from '../../apps/desktop/src/renderer/nav/workspace-panels.ts';
import { todoDefinition } from '../../apps/desktop/src/main/action-items/todo.ts';

const manifest = async (file) => JSON.parse(await readFile(file, 'utf8'));
const routeId = (case_) => case_.openDemo?.type === 'views' ? 'view-*' : (case_.route ?? 'chat').replace(/^#\/?/, '').split(/[/?]/)[0];

async function seededNav(repo) {
  const root = path.join(repo, 'plugins', 'agent');
  const entries = await readdir(root, { withFileTypes: true });
  const types = [todoDefinition];
  for (const entry of entries.filter((item) => item.isDirectory())) {
    const file = path.join(root, entry.name, 'plugin.json');
    const plugin = await manifest(file).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    const contributes = plugin?.extensions?.difm;
    if (contributes?.enabledByDefault !== false) types.push(...(contributes?.taskTypes ?? []));
  }
  // User/plugin-authored pinned pages share the view route family. Exercise this with the
  // seed's pinned task view, whose id is generated separately for each profile.
  const panels = workspacePanels(DIFM_PANELS, types.map((item) => ({ ...item, enabled: true })), {
    saved: [{ id: '*', title: 'Pinned custom page', pinned: true, pinOrder: 0 }], plugins: [],
  });
  const { groups } = createNavModel({ panels, defaultPanelId: 'chat' });
  const { fixed, visible } = sidebarLayout(groups, defaultSidebarOrder);
  return [...fixed, ...visible].flatMap(({ label, items }) => items.map(({ id, label: name }) => ({ id, name, group: label ?? 'Pinned' })));
}

export async function writeCoverage({ repo, cases }) {
  const nav = await seededNav(repo);
  const existing = await manifest(path.join(repo, 'evals/fixtures/existing-coverage.json'));
  const errors = [];
  const ids = new Set(nav.map(({ id }) => id));
  const caseIds = new Set(cases.map(({ id }) => id));
  for (const [id, casesForPage] of Object.entries(existing)) {
    if (!ids.has(id)) errors.push(`Unknown sidebar page ${id} in existing-coverage.json.`);
    for (const caseId of casesForPage) if (!caseIds.has(caseId)) errors.push(`Unknown coverage case ${caseId}.`);
  }
  for (const c of cases) {
    for (const id of c.coverage ?? []) if (!ids.has(id)) errors.push(`${c.id} names an unknown sidebar page ${id}.`);
  }
  const rows = nav.map(({ id, name, group }) => {
    const candidates = cases.filter((c) => !c.skip && c.engines.length && ((existing[id] ?? []).includes(c.id) || c.coverage?.includes(id)));
    const dock = candidates.filter((c) => c.surface === 'dock' && (routeId(c) === id || id === 'chat')).map((c) => c.id);
    const main = candidates.filter((c) => c.surface === 'main').map((c) => c.id);
    const journey = Object.hasOwn(journeys, id);
    for (const [kind, present] of [['dock', dock.length], ['main', main.length], ['journey', journey]]) {
      if (!present) errors.push(`${name} (${id}) is missing ${kind} coverage.`);
    }
    return `| ${group} | ${name} | \`${id}\` | ${dock.join(', ') || 'Missing'} | ${main.join(', ') || 'Missing'} | ${journey ? `\`--section ${id}\`` : 'Missing'} |`;
  });
  const browser = cases.filter((c) => c.browserFixture && !c.skip && c.engines.includes('codex'));
  const browserDock = browser.filter((c) => c.surface === 'dock').map((c) => c.id);
  const browserMain = browser.filter((c) => c.surface === 'main').map((c) => c.id);
  const browserJourney = Object.hasOwn(journeys, 'browser');
  if (browser.length < 8 || !browserDock.length || !browserMain.length || !browserJourney) {
    errors.push('Browser coverage needs eight Codex cases across dock and main Chat plus the browser settings journey.');
  }
  rows.push(`| Settings | Chrome extension connection | \`settings?tab=action-modes\` | ${browserDock.join(', ') || 'Missing'} | ${browserMain.join(', ') || 'Missing'} | ${browserJourney ? '\`--section browser\`' : 'Missing'} |`);
  const ainsep = cases.filter((c) => c.suite === 'ainsep' && !c.skip);
  const ainsepCore = ainsep.filter((c) => c.tier === 'core' && !c.holdout);
  const ainsepStress = ainsep.filter((c) => c.tier === 'stress' && !c.holdout);
  const ainsepHoldouts = ainsep.filter((c) => c.holdout);
  const ainsepQuick = ainsepCore.filter((c) => c.quick);
  if (ainsep.length < 30 || !ainsepCore.length || !ainsepStress.length || !ainsepHoldouts.length ||
      !ainsepQuick.length || !ainsep.some((c) => c.surface === 'main') || !ainsep.some((c) => c.surface === 'dock')) {
    errors.push('AINSEP coverage needs at least 30 cases across quick, core, stress, holdout, main and dock.');
  }
  const workflows = cases.filter((c) => c.workflow && !c.skip);
  const held = workflows.filter((c) => c.holdout);
  if (workflows.length < 20 || held.length * 5 !== workflows.length) errors.push('Require at least 20 workflows with exactly 20% held out.');
  for (const c of workflows) {
    if (new Set(c.sections).size < 3 || new Set(c.sections).size > 5 || c.turns.filter(({ say, reply }) => say || reply).length < 2) {
      errors.push(`${c.id} needs 3–5 distinct pages and at least two prompts.`);
    }
    for (const id of c.sections ?? []) if (!ids.has(id)) errors.push(`${c.id} names an unknown page ${id}.`);
  }
  const lines = ['# Sidebar coverage', '', 'Generated by `npm run evals -- --coverage` from the renderer panel registry and sidebar defaults, including the seeded task types and the pinned-view route family.', '',
    'The main Chat page has its own composer. Its dock case starts from another page and opens main Chat. Dashboard is the pinned workspace overview on this base.', '',
    `${nav.length} sidebar entries, ${workflows.length} multi-turn workflows, and ${held.length} held-out workflows. A row records registered coverage. Runtime assertions are reported by the eval and journey commands.`, '',
    '| Group | Page | Route | Dock AI | Main chat AI | UI journey |', '| --- | --- | --- | --- | --- | --- |', ...rows, '',
    '## Opt-in AINSEP in Chrome', '',
    `${ainsep.length} cases on the real AINSEP extension and companion, separate from the existing DIFM Chrome Tab coverage above. Quick is a subset of core. Holdouts do not run in core or stress. See [run instructions and limits](../ainsep-evals-2026-12-06.md).`, '',
    '| Tier | Cases | Scenario file |', '| --- | ---: | --- |',
    `| Quick | ${ainsepQuick.length} | [ainsep.json](../../evals/scenarios/ainsep.json) |`,
    `| Core | ${ainsepCore.length} | [ainsep.json](../../evals/scenarios/ainsep.json) |`,
    `| Stress | ${ainsepStress.length} | [ainsep-stress.json](../../evals/scenarios/ainsep-stress.json) |`,
    `| Holdout | ${ainsepHoldouts.length} | [ainsep-holdout.json](../../evals/scenarios/ainsep-holdout.json) |`, '',
    ...(errors.length ? ['## Missing coverage', '', ...errors.map((error) => '- ' + error), ''] : [])];
  const markdown = lines.join('\n');
  const dir = path.join(repo, 'development', 'evals');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'coverage.md'), markdown);
  console.log(markdown);
  return errors.length === 0;
}
