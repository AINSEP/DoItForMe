// Jini-first diff guard: looks at what this branch ADDS compared with main.
// The folder guard (check-generic-placement.mjs) only sees new top-level folders; a 12-19 blind test
// showed generic code also lands inside existing modules, and that an agent can allowlist its own folder.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const queuedPath = 'development/jini-queued.json';
const allowlistPath = 'development/app-local-allowlist.json';
const maxQueuedGrowth = 10;
const savedCharts = 'features/admin/src/adapters/saved-charts.ts';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
}

// git exits non-zero for a missing ref, path or repo: that is an expected "not there". Anything else
// (git not installed, output too large) is a real failure and must stop the guard, not switch it off.
function gitIfPresent(...args) {
  try { return git(...args); } catch (error) {
    if (typeof error?.status === 'number' && error.status !== 0) return undefined;
    throw error;
  }
}

function baseRef() {
  const candidates = [process.env.JINI_FIRST_BASE, process.env.DIFM_GUARD_BASE, process.env.GITHUB_BASE_REF && `origin/${process.env.GITHUB_BASE_REF}`, 'origin/main'];
  for (const ref of candidates.filter(Boolean)) {
    const found = gitIfPresent('merge-base', 'HEAD', ref);
    if (found) return found.trim();
  }
  return undefined;
}

const base = gitIfPresent('rev-parse', '--git-dir') === undefined ? undefined : baseRef();
if (!base) {
  console.log('check-jini-first-diff: no git base found; skipped.');
  process.exit(0);
}

// A commit trailer "Jini-check: ..." must name the Jini entry point used or the JINI GAP sent.
const trailers = git('log', '--format=%B', `${base}..HEAD`)
  .split('\n').filter((line) => /^Jini-check:/i.test(line.trim()));

const failures = [];
const fail = (message) => failures.push(message);

// 1. The app-local allowlist may only shrink without owner approval.
// Pushes to main were already checked on their PR, where the owner's label is visible.
if (existsSync(allowlistPath) && process.env.GITHUB_EVENT_NAME !== 'push') {
  // Main has no allowlist yet when this guard itself lands: then the committed list is the baseline.
  const beforeText = gitIfPresent('show', `${base}:${allowlistPath}`);
  const before = beforeText === undefined ? undefined : JSON.parse(beforeText);
  const known = new Set((before ?? []).map((entry) => entry.path));
  const added = before ? JSON.parse(readFileSync(allowlistPath, 'utf8')).filter((entry) => !known.has(entry.path)) : [];
  if (added.length > 0 && process.env.APP_LOCAL_APPROVED !== 'true') {
    fail(`New app-local exceptions need the owner's OK (PR label "app-local-approved"): ${added.map((entry) => entry.path).join(', ')}. Don't build it here: write the JINI GAP in the PR body and stop.`);
  }
}

// Added lines per file, from the diff against main.
const added = new Map();
let file;
for (const line of git('diff', '--unified=0', '--no-color', base, '--', '.', ':(exclude)development/**', ':(exclude)**/*.md', ':(exclude)**/*.test.*').split('\n')) {
  if (line.startsWith('+++ ')) { file = line.slice(4).replace(/^b\//, ''); continue; }
  if (!file || file === '/dev/null') continue;
  if (line.startsWith('+') && !line.startsWith('+++')) {
    const entry = added.get(file) ?? { plus: 0, minus: 0, lines: [] };
    entry.plus += 1; entry.lines.push(line.slice(1)); added.set(file, entry);
  } else if (line.startsWith('-') && !line.startsWith('---')) {
    const entry = added.get(file) ?? { plus: 0, minus: 0, lines: [] };
    entry.minus += 1; added.set(file, entry);
  }
}

// A trailer that names a Jini entry counts only if the diff really uses that package (12-19 run 2:
// trailers are self-written, so "@jini-ai/x" with no @jini-ai/x import is not evidence).
const addedText = [...added.values()].flatMap((entry) => entry.lines).join('\n');
const usesNamedEntry = (line) => (line.match(/@jini-ai\/[a-z0-9-]+/g) ?? []).some((name) => addedText.includes(`${name}/`) || addedText.includes(`${name}'`) || addedText.includes(`${name}"`));
const acknowledged = trailers.some((line) => /JINI GAP:/.test(line) || usesNamedEntry(line));

// The queued list comes from the base, so a branch can't weaken the guard by editing or deleting it
// (development/** is outside the diff). Only when the base has no list yet (bootstrap) is the branch's copy used.
const queuedText = gitIfPresent('show', `${base}:${queuedPath}`) ?? (existsSync(queuedPath) ? readFileSync(queuedPath, 'utf8') : undefined);
if (!queuedText) {
  console.error(`check-jini-first-diff: ${queuedPath} is missing; the Jini-first guard can't run.`);
  process.exit(1);
}
const queued = JSON.parse(queuedText);
// Apply the saved-chart freeze on the branch that queues it, as well as after integration.
if (!queued.modules.some(({ path }) => path === savedCharts) && existsSync(queuedPath)) {
  const working = JSON.parse(readFileSync(queuedPath, 'utf8'));
  const entry = working.modules.find(({ path }) => path === savedCharts);
  if (entry) queued.modules.push(entry);
}
const matchesPath = (path, pattern) => (pattern.endsWith('/') ? path.startsWith(pattern) : path === pattern || path.startsWith(`${pattern}/`))
  || (pattern.includes('*') && new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}(/|$)`).test(path));

// 2. Growth inside a module that is queued to swap to (or move into) Jini.
const growth = new Map();
for (const [path, entry] of added) {
  const module = queued.modules.find((candidate) => matchesPath(path, candidate.path));
  if (!module) continue;
  const total = growth.get(module) ?? 0;
  growth.set(module, total + entry.plus - entry.minus);
}
for (const [module, net] of growth) {
  if (module.path === savedCharts && net > 0) {
    fail(savedCharts + ' grew by ' + net + ' line(s). Saved-chart storage is frozen while it is queued for Jini.');
  } else if (net > maxQueuedGrowth && !acknowledged) {
    fail(`${module.path} grew by ${net} lines, but it is queued for Jini: ${module.jini}. Use that entry point, or send a JINI GAP and add a "Jini-check: JINI GAP: <spec>" commit trailer.`);
  }
}

// 3. Generic signals (vendor APIs, spreadsheet/cron/voice libraries, JSON-RPC servers, queued app packages) in added lines.
for (const [path, entry] of added) {
  for (const signal of queued.signals) {
    const pattern = new RegExp(signal.pattern);
    const hit = entry.lines.find((line) => pattern.test(line));
    if (hit && !acknowledged) {
      const appPackage = hit.match(/@difm\/([a-z-]+)/)?.[1];
      const jini = (appPackage && queued.modules.find((candidate) => candidate.path === `packages/${appPackage}`)?.jini) || signal.jini;
      fail(`${path}: "${hit.trim().slice(0, 100)}" is generic (${signal.what}). Jini: ${jini}. Use it, or send a JINI GAP and add a "Jini-check: JINI GAP: <spec>" commit trailer.`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Jini-first check failed (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log(`check-jini-first-diff: ok (${added.size} changed files checked against ${base.slice(0, 8)}${acknowledged ? '; Jini-check trailer present' : ''}).`);
}
