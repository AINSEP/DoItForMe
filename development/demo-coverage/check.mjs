import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { analyzeContracts, walk } from '../scripts/parity-inventory.ts';
import { legacyAliases } from '../../apps/desktop/src/main/commands/aliases.ts';
import { loadScenarios } from '../../evals/lib/scenarios.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const dir = 'development/demo-coverage';
const allowFile = `${dir}/coverage-allowlist.json`;
const app = 'apps/desktop/src';
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const json = (file) => JSON.parse(read(file));
const files = (pattern) => globSync(pattern, { cwd: root }).sort();
const ast = (file) => ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
const list = (node, predicate) => {
  const found = [];
  walk(node, (child) => { if (predicate(child)) found.push(child); });
  return found;
};
const init = (source, name) => {
  const matches = list(source, (n) => ts.isVariableDeclaration(n) && n.name.getText() === name);
  if (matches.length !== 1 || !matches[0].initializer) throw new Error(`Expected one declaration of ${name}`);
  return matches[0].initializer;
};
const prop = (object, name) => object.properties.find((p) => (p.name?.text ?? p.name?.getText()) === name)?.initializer;
const exactId = /^[A-Za-z][\w-]*(?:\.[A-Za-z][\w-]*)*$/u;
const canonical = (id) => Object.hasOwn(legacyAliases, id) ? legacyAliases[id] : id;
const computerId = (operation) => 'computer.' + (operation === 'readClipboard' ? 'read_clipboard' : operation);
const key = (id, profile) => `${id}@${profile}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const normalize = (value) => value.replace(/\s+/gu, ' ').trim();

function inventory() {
  const source = (pattern) => files(pattern).filter((file) => !/\.(?:test|spec)\.[^.]+$|\/testing\//u.test(file));
  const desktop = source(`${app}/**/*.{ts,tsx,cts}`);
  const feature = source('features/*/src/**/*.{ts,tsx,mts,cts}');
  const plugins = source('plugins/agent/*/src/tools/**/*.{ts,mts}');
  const { visible, hidden } = analyzeContracts(root, [
    ...desktop, ...feature, ...plugins, ...source('packages/contracts/src/**/*.ts'),
  ]).toolVisibility([...desktop.filter((file) => file.includes('/main/')), ...plugins,
    ...feature.filter((file) => /\/src\/tools(?:\/|\.[^/]+$)/u.test(file))]);
  const mcp = ast(`${app}/main/commands/mcp.ts`);
  const set = (name) => new Set(init(mcp, name).arguments[0].elements.map((n) => n.text));
  const tasks = set('taskTurnCommands');
  const pages = set('pageControls');
  pages.add('page.context'); // Added to the set after its declaration.
  const inbox = set('notificationInboxCommands');
  const profile = (id) => id.startsWith('logins.') ? 'browser-chat' : id === 'phone.saveAttachment' ? 'phone-run'
    : tasks.has(id) && id.startsWith('taskRun.') ? 'task-run' : pages.has(id) || inbox.has(id) ? 'page-control'
      : id.startsWith('calendar.') ? 'plugin:difm-calendar' : id.startsWith('computer.') ? 'computer-session' : 'desktop';
  const catalog = new Map();
  function add(id, exposure = profile(id)) {
    if (typeof id !== 'string' || !exactId.test(id) || canonical(id) !== id || hidden.has(id)) throw new Error(`Invalid reachable registration: ${id}`);
    if (catalog.has(id) && catalog.get(id) !== exposure) throw new Error(`Conflicting exposure for ${id}`);
    catalog.set(id, exposure);
  }
  for (const id of visible) if (!hidden.has(id)) add(id);
  const browser = init(ast('plugins/agent/browser-tab/protocol.mjs'), 'commands');
  for (const entry of browser.properties) add(entry.name.text, 'browser-fixture');
  const computer = ast('features/extensions/src/core/computer-use/tools.ts');
  const prefix = init(computer, 'computerCommandId').body.left.text;
  for (const entry of init(computer, 'computerTools').expression.properties) add(prefix + entry.name.text);
  const external = ast('features/extensions/src/tools/external-mcp.ts');
  const call = list(external, (n) => ts.isFunctionDeclaration(n) && n.name?.text === 'callCommand')[0];
  add(init(call, 'id').text, 'external-mcp');
  add(init(ast(`${app}/contracts/chat-chart.ts`), 'renderUiToolId').text);
  add(prop(init(ast('features/admin/src/adapters/command-activity.ts'), 'gapListDescriptor').expression, 'id').text);
  for (const file of files('plugins/agent/*/plugin.json')) {
    const manifest = json(file);
    const contribution = manifest.extensions?.difm;
    for (const id of Object.keys(contribution?.actions ?? {})) add(id, `plugin:${manifest.name}`);
    if (contribution?.postWrite) add(contribution.postWrite.tool, `plugin:${manifest.name}`);
  }
  return { catalog, hidden };
}

// Recognize exact ledger predicates, not tool names in projections, comments, prompts, or text matchers.
function ledger(check) {
  if (check.type !== 'sql' || typeof check.query !== 'string') return { refs: [], proved: [] };
  const match = /^\s*SELECT\s+(.*?)\s+FROM\s+(command_operations|tool_attempts)\b([\s\S]*?)\bWHERE\s+([\s\S]+)$/iu.exec(check.query);
  if (!match) return { refs: [], proved: [] };
  const [, rawColumns, rawTable, joins, filter] = match;
  const columns = normalize(rawColumns);
  const table = rawTable.toLowerCase();
  const field = table === 'tool_attempts' ? 'tool' : 'command';
  const exact = new RegExp(`(?<![\\w.])(?:(\\w+)\\.)?${field}\\s*=\\s*'([^']+)'`, 'giu');
  const members = new RegExp(`(?<![\\w.])(?:(\\w+)\\.)?${field}\\s+IN\\s*\\(((?:\\s*'[^']+'\\s*,)*\\s*'[^']+'\\s*)\\)`, 'giu');
  const terms = filter.trim().split(/\s+AND\s+/iu);
  const atoms = [...filter.matchAll(exact), ...filter.matchAll(members)];
  const idsOf = (atom) => [...atom[0].matchAll(/'([^']+)'/gu)].map((m) => m[1]);
  const folded = new RegExp(`\\blower\\(\\s*${field}\\s*\\)\\s+IN\\s*\\(((?:\\s*'[^']+'\\s*,)*\\s*'[^']+'\\s*)\\)`, 'giu');
  const refs = [...atoms.flatMap(idsOf), ...[...filter.matchAll(folded)].flatMap(idsOf).map((id) => ({ folded: id }))];
  const proved = [];
  const relation = new RegExp(`^\\s*(\\w+)?(?:\\s+JOIN\\s+${table}\\s+(\\w+)\\s+ON\\s+[\\w.]+\\s*=\\s*[\\w.]+)?\\s*$`, 'iu').exec(joins);
  const ambiguous = /\b(?:OR|UNION|EXCEPT|INTERSECT|LIMIT|NOT|HAVING|GROUP)\b|[;]|--|\/\*/iu.test(filter);
  if (!relation || ambiguous) return { refs, proved };
  for (const atom of atoms) {
    const [predicate, alias] = atom;
    if (alias ? !relation.slice(1).includes(alias) : relation[2]) continue;
    if (!terms.includes(predicate)) continue;
    const ids = idsOf(atom);
    const prefix = alias ? alias + '.' : '';
    const since = terms.some((t) => {
      const [field, bound] = t.replace(/\s+/gu, '').split('>=');
      return field === prefix + 'at' && /^:(?:turn_)?since_(?:ms|iso|s)$/u.test(bound);
    });
    const status = field === 'tool' ? 'outcome' : 'state';
    const state = terms.map((t) => /^([\w.]+)\s*=\s*'([^']+)'$/u.exec(t)).find((m) => m?.[1] === prefix + status)?.[2];
    const observed = field === 'tool' ? /^(completed|denied|cancelled)$/u.test(state) : /^(applied|undone)$/u.test(state);
    const countQuery = /^count\(\*\)$/iu.test(columns);
    const zero = (check.max === 0 && (check.min ?? 0) === 0) || (countQuery && check.equals === 0);
    const hasRows = (Number.isInteger(check.min) && check.min >= 1 && (check.max ?? Infinity) >= check.min && !countQuery)
      || (countQuery && Number.isInteger(check.equals) && check.equals > 0);
    const distinct = new RegExp(`^distinct\\s+${field}$`, 'iu').test(columns) && check.min === ids.length;
    if (since && (zero || (hasRows && observed && (ids.length === 1 || distinct)))) proved.push(...ids);
  }
  return { refs, proved };
}

const scenarioChecks = (c) => [...c.checks, ...c.turns.flatMap((t) => [...(t.checks ?? []), ...(t.beforeApprovalChecks ?? [])])];
const assertCall = /^(?:assert(?:\.(?:equal|notEqual|deepEqual|strictEqual|deepStrictEqual|ok|match|rejects|throws))?|show|hide|\w+\.waitForURL|\w+\.waitForFunction|expect\(.*\)\.(?:toBe\w*|toEqual|toHave\w*))$/u;
function sourceEvidence(kind, file, title, assertion) {
  if (kind === 'journey' ? file !== 'journeys/sections.mjs'
    : !/^(?:apps|packages|features)\/(?:[\w.-]+\/)+(?:[\w.-]+\.test\.[cm]?[jt]s|repository-contract\.ts)$/u.test(file)) return false;
  const scope = ast(file);
  const found = list(scope, (n) => ts.isCallExpression(n) && (kind === 'journey' ? n.expression.getText() === 'step'
    : /^(?:it|test)$/u.test(n.expression.getText())) && n.arguments[0]?.text === title);
  return found.length === 1 && found[0].arguments[1] && list(found[0].arguments[1], (n) => ts.isCallExpression(n)
    && assertCall.test(n.expression.getText()) && n.arguments.some((a) => list(a, (part) => ts.isPropertyAccessExpression(part) || ts.isElementAccessExpression(part)
      || ts.isCallExpression(part) || ts.isIdentifier(part)).length) && normalize(n.getText()) === assertion).length === 1;
}

function outcomeEvidence(check) {
  switch (check?.type) {
    case 'sql': return !/\b(?:command_operations|tool_attempts)\b/iu.test(check.query)
      && /^\s*SELECT\b[\s\S]+\bFROM\s+\w+[\s\S]+\bWHERE\s+\S/iu.test(check.query)
      && ['min', 'max', 'equals'].some((field) => Object.hasOwn(check, field));
    case 'task': return Boolean(check.title && (check.fields || check.status || Object.hasOwn(check, 'trashed')));
    case 'library': return Boolean(check.name && (check.fresh || check.formValues || check.pdfText || check.exists === false));
    case 'deck': return Boolean(check.title && check.slideTitles?.length);
    case 'url': return /[#/?]/u.test(check.matches);
    default: return false;
  }
}

function assess({ catalog, hidden = new Set(), cases = [], mappings = [], allow, bases = [], remote = new Set(), sourceCheck = sourceEvidence,
  legacy = new Set(), today = new Date().toISOString().slice(0, 10) }) {
  const errors = [];
  const covered = { eval: new Set(), journey: new Set(), unit: new Set() };
  const usedLegacy = new Set();
  const known = new Set([...catalog.keys(), ...hidden]);
  const folded = new Map([...known].map((id) => [id.toLowerCase(), id]));
  const identity = (raw, where) => {
    if (typeof raw?.folded === 'string') raw = folded.get(raw.folded) ?? raw.folded;
    if (typeof raw !== 'string' || !exactId.test(raw)) { errors.push(`Invalid command ID ${raw} in ${where}`); return; }
    const id = canonical(raw);
    if (known.has(id)) return id;
    const historical = `${where}:${raw}`;
    if (legacy.has(historical)) usedLegacy.add(historical);
    else errors.push(`Unknown command ${raw} in ${where}`);
  };
  function refs(ids, where) {
    const seen = new Set();
    for (const raw of ids) {
      const id = identity(raw, where);
      if (!id) continue;
      if (seen.has(id)) errors.push(`Duplicate canonical ID ${id} in ${where}`);
      seen.add(id);
    }
    return seen;
  }
  const credit = (kind, ids) => { for (const id of ids) if (catalog.has(id)) covered[kind].add(id); };
  for (const c of cases) {
    const where = `eval ${c.id}`;
    refs(c.toolCoverage ?? [], where + ' intent'); // Intent is validated but never credited on its own.
    for (const check of scenarioChecks(c)) {
      const { refs: ids, proved } = ledger(check);
      refs(ids, where + ' ledger');
      if (!c.skip) credit('eval', proved.map(canonical));
      const computer = check.type === 'computerSession' ? [check.operation]
        : check.type === 'computer' ? (check.operations ?? []) : [];
      for (const operation of new Set(computer)) {
        const id = identity(computerId(operation), where);
        if (!c.skip && Number.isInteger(check.count ?? 1) && (check.count ?? 1) >= 0) credit('eval', [id]);
      }
      if (check.type === 'browserReview') {
        const id = identity(check.command ?? 'action.reviewBrowser', where);
        if (!c.skip && Array.isArray(check.decisions) && check.decisions.length) credit('eval', [id]);
      }
      if (check.type === 'browserAudit') for (const receipt of check.sequence ?? [check]) {
        for (const operation of [].concat(receipt.operation ?? [])) {
          if (!remote.has(operation)) errors.push(`Unknown browser fixture operation ${operation} in ${where}`);
        }
      }
    }
  }
  for (const entry of legacy) if (!usedLegacy.has(entry)) errors.push(`Stale historical reference: ${entry}`);
  for (const [kind, file, title, assertion, ids] of mappings) {
    const where = `${kind} ${file} / ${title}`;
    const targets = refs(ids, where);
    const c = kind === 'eval' && cases.find((candidate) => candidate.id === title && candidate.file === file && !candidate.skip);
    const concrete = c ? outcomeEvidence(assertion)
      && scenarioChecks(c).some((check) => same(check, assertion))
      : ['journey', 'unit'].includes(kind) && assertion && sourceCheck(kind, file, title, assertion);
    if (!concrete || !targets.size) {
      errors.push(`Missing concrete assertion in ${where}: ${JSON.stringify(assertion)}`);
    } else credit(kind, targets);
  }
  const exceptions = new Set();
  for (const [pair, entry] of Object.entries(allow)) {
    const [raw, profile, extra] = pair.split('@');
    const id = exactId.test(raw) ? canonical(raw) : undefined;
    if (extra !== undefined || !id || !catalog.has(id) || profile !== catalog.get(id)) {
      errors.push(`Invalid exception key ${pair}; use an exact catalog ID and exposure profile`);
      continue;
    }
    const canonicalKey = key(id, profile);
    if (exceptions.has(canonicalKey)) errors.push(`Duplicate canonical exception ${canonicalKey}`);
    exceptions.add(canonicalKey);
    if (raw !== id) errors.push(`Exception must use canonical ID ${id}, not ${raw}`);
    const validDate = /^\d{4}-\d\d-\d\d$/u.test(entry?.expiry) && Number.isFinite(Date.parse(entry.expiry))
      && new Date(entry.expiry).toISOString().slice(0, 10) === entry.expiry && entry.expiry > today;
    if (!entry || !same(Object.keys(entry).sort(), ['expiry', 'owner', 'reason', 'todo']) || !validDate
      || !['owner', 'reason', 'todo'].every((field) => typeof entry[field] === 'string' && entry[field].trim())) {
      errors.push(`Invalid or expired exception ${pair}; require owner, reason, todo/issue and future UTC expiry`);
    }
    for (const base of bases) {
      if (!Object.hasOwn(base, pair)) { errors.push(`Allowlist grew: ${pair} is absent from trusted base`); break; }
      if (entry?.expiry > base[pair].expiry) { errors.push(`Exception expiry extended: ${pair}`); break; }
    }
  }
  const evalJourney = new Set([...covered.eval, ...covered.journey]);
  const all = new Set([...evalJourney, ...covered.unit]);
  for (const [id, profile] of catalog) {
    const pair = key(id, profile);
    if (all.has(id) && exceptions.has(pair)) errors.push(`Stale exception: ${pair} now has an assertion`);
    if (!all.has(id) && !exceptions.has(pair)) errors.push(`Uncovered command: ${pair}`);
  }
  return { errors, totals: { catalogIDs: catalog.size, uiOnlyIDs: hidden.size, coveredIDs: all.size,
    unitOnlyIDs: all.size - evalJourney.size, noEvalOrJourneyIDs: catalog.size - evalJourney.size,
    allowlistSize: Object.keys(allow).length } };
}

function remoteContracts() {
  const { fixtureNames, calendarTools, anchors } = json(`${dir}/fixtures/remote-contracts.json`);
  const calendar = json('plugins/agent/google-calendar/plugin.json').extensions.difm.oauth.calendar.readTools;
  if (!same(calendar, Object.keys(calendarTools))) throw new Error('Google Calendar representative read-tool snapshot changed');
  const descriptors = init(ast('plugins/agent/google-calendar/server.mjs'), 'tools');
  for (const [name, [required, handler]] of Object.entries(calendarTools)) {
    const tool = prop(descriptors, name);
    if (!tool || !same(prop(tool, 'inputSchema')?.arguments?.[1]?.elements?.map((n) => n.text), required)
      || prop(tool, 'annotations')?.getText() !== 'read' || prop(tool, 'run')?.getText() !== handler) {
      throw new Error(`Google Calendar representative schema/dispatch changed: ${name}`);
    }
  }
  const names = list(init(ast('evals/lib/ainsep-mcp.mjs'), 'tools'), ts.isNoSubstitutionTemplateLiteral)[0].text.trim().split(/\s+/u);
  if (!fixtureNames.length || !fixtureNames.every((name) => names.includes(name))) throw new Error('AINSEP representative fixture-tool snapshot changed');
  for (const [file, symbol, fragments] of anchors) {
    const source = ast(file);
    const declarations = list(source, (n) => ts.isFunctionDeclaration(n) && n.name?.text === symbol);
    const nodes = new Set(declarations.length === 1
      ? list(declarations[0].body, (n) => !ts.isStringLiteralLike(n)).map((n) => normalize(n.getText())) : []);
    for (const fragment of fragments) if (!nodes.has(fragment)) throw new Error(`Remote contract changed: ${file} / ${symbol} / ${fragment}`);
  }
  const controls = ast('evals/lib/ainsep.mjs');
  const lifecycle = list(controls, (n) => ts.isStringLiteralLike(n) && /^user\.[a-z]+$/u.test(n.text)).map((n) => n.text);
  const actions = list(init(controls, 'duringTurn'), (n) => ts.isBinaryExpression(n) && n.left.getText() === 'action.do'
    && n.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken && ts.isStringLiteral(n.right));
  return new Set([...names, ...lifecycle, ...actions.map((n) => 'user.' + n.right.text), 'fixture.policy']);
}

const git = (...args) => execFileSync('git', ['--no-replace-objects', ...args], { cwd: root, encoding: 'utf8' }).trim();
// Pin the reviewed adoption blob, allowing the same introduction to be rebased or squash-merged.
const seedBlob = 'a966feff24591abeca4b0ca99206b483399a9365';
function trustedBases(extra) {
  if (git('rev-parse', '--is-shallow-repository') !== 'false') throw new Error('Full Git history is required for the allowlist ratchet');
  const history = git('log', '--full-history', '--format=%H', 'HEAD', '--', allowFile).split('\n').filter(Boolean);
  const adopted = history.findLast((rev) => git('rev-parse', `${rev}:${allowFile}`) === seedBlob);
  if (!adopted) throw new Error('Cannot find the reviewed allowlist adoption blob in HEAD history');
  const revisions = new Set([adopted, 'HEAD', ...history]);
  if (extra) {
    const rev = git('rev-parse', '--verify', '--end-of-options', `${extra}^{commit}`);
    git('merge-base', '--is-ancestor', adopted, rev);
    git('merge-base', '--is-ancestor', rev, 'HEAD');
    revisions.add(rev);
  }
  const at = (rev, file) => JSON.parse(git('show', `${rev}:${file}`));
  const legacyFile = `${dir}/fixtures/historical-refs.json`;
  const initialLegacy = new Set(at(adopted, legacyFile));
  const legacy = json(legacyFile);
  if (legacy.some((entry) => !initialLegacy.has(entry))) throw new Error('Historical reference exceptions may not grow');
  return { bases: [...revisions].map((rev) => at(rev, allowFile)), legacy: new Set(legacy) };
}

function runFixtures() {
  const { catalog, cases, fixtures } = json(`${dir}/fixtures/negative.json`);
  const good = assess({ catalog: new Map(catalog), cases, allow: {}, bases: [{}] });
  if (good.errors.length) throw new Error(`Fixture control failed: ${good.errors.join('; ')}`);
  for (const f of fixtures) {
    const result = assess({ catalog: new Map([...catalog, ...(f.addCatalog ?? [])]), cases: f.cases ?? cases,
      mappings: f.mappings ?? [], allow: f.allow ?? {}, bases: f.bases ?? [{}], today: '2026-12-08' });
    if (!result.errors.length || !f.expect.every((message) => result.errors.some((error) => error.includes(message)))) {
      throw new Error(`${f.name}: expected ${f.expect.join(', ')} and got ${result.errors.join('; ')}`);
    }
    console.log(`FAIL as expected — ${f.name}`);
  }
}

function readAllow() {
  const raw = read(allowFile);
  const entries = ts.parseJsonText(allowFile, raw).statements[0]?.expression?.properties;
  if (!entries || new Set(entries.map((p) => p.name.text)).size !== entries.length) {
    throw new Error('Allowlist must be an object with unique keys');
  }
  return JSON.parse(raw);
}

const args = process.argv.slice(2);
try {
  if (same(args, ['--fixtures'])) runFixtures();
  else {
    if (args.length && !(args.length === 2 && args[0] === '--base')) throw new Error('Usage: node development/demo-coverage/check.mjs [--base <trusted-commit> | --fixtures]');
    const result = assess({ ...inventory(), cases: await loadScenarios({ dir: path.join(root, 'evals/scenarios') }),
      mappings: json(`${dir}/fixtures/evidence.json`),
      remote: remoteContracts(), allow: readAllow(), ...trustedBases(args[1]) });
    console.log(JSON.stringify(result.totals));
    for (const error of result.errors) console.error(error);
    if (result.errors.length) process.exitCode = 1;
  }
} catch (error) {
  console.error(`Demo coverage gate: ${error.message}`);
  process.exitCode = 1;
}
