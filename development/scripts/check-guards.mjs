import { changeBase, changedFiles } from '../../scripts/changed-files.mjs';
import { quickFindings } from './lib/guard-quick.mjs';
import { frozenCanvasFiles } from '../../apps/desktop/eslint.config.mjs';
import { checkStorageRatchet } from './lib/guard-storage.mjs';
import { checkErrorRatchet } from './lib/guard-error-ratchet.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { scanLocale } from './lib/guard-locale.mjs';
import { scanI18n } from '../../apps/desktop/scripts/i18n-check.mjs';
import { scanBoundaries } from './lib/guard-boundaries.mjs';
import { scanDocPaths } from './lib/guard-doc-paths.mjs';
import { scanHooks } from './lib/guard-hooks.mjs';
import { legacyRendererCeiling, scanLint } from './lib/guard-lint.mjs';
import { adoptionSource, baselineFile, compareDebt, exactRenames, resolvedBase, snapshot, trustedSnapshot, workingSnapshot } from './lib/guard-ratchet.mjs';
import { code, git, sourceFiles } from './lib/guard-source.mjs';
import { scanCommandInput } from './lib/guard-command-input.mjs';
import { scanWhy } from './lib/guard-why.mjs';
import { checkStructure } from './lib/guard-structure.mjs';
import { scanSqlPlaceholders } from './lib/guard-sql-placeholders.mjs';

const root = path.resolve(import.meta.dirname, '../..');

function show(label, rows) {
  if (!rows.length) return;
  console.error(`${label} (${rows.length})`);
  for (const row of rows.slice(0, 80)) {
    console.error(typeof row === 'string' ? row : `  ${row.file}${row.line ? `:${row.line}:${row.column ?? 1}` : ''} ${row.rule} [${row.value}] ${row.message ?? row.key}`);
  }
  if (rows.length > 80) console.error(`  … ${rows.length - 80} more`);
}

function tally(rows) {
  const rules = new Map();
  for (const { rule } of rows) rules.set(rule, (rules.get(rule) ?? 0) + 1);
  return Object.fromEntries([...rules.entries()].sort());
}

function sizesAt(source, files) {
  const sizes = {};
  for (const file of files.filter((file) => code.test(file) || file.endsWith('.css'))) {
    const lines = readFileSync(path.join(source, file), 'utf8').split('\n');
    const count = lines.length - Number(lines.at(-1) === '');
    if (count > 500) sizes[file] = count;
  }
  return sizes;
}

function sizeReport(current, initial) {
  const oldTotal = Object.keys(initial).length;
  const newTotal = Object.keys(current).length;
  console.log(`INFO files over 500 lines: ${oldTotal} at adoption → ${newTotal} now. File size is non-blocking.`);
  for (const [file, count] of Object.entries(current).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))) {
    const old = initial[file];
    console.log(`  ${count} ${file} (${old === undefined ? 'new to report' : `${count - old >= 0 ? '+' : ''}${count - old} lines`})`);
  }
}

// Changes to these frozen sources: hook injection, the block dialog's settings fields, and readable
// block names with no move or remove on the page itself. The draft now delegates edits to the shared controls.
// Continue checking their exact bytes.
const frozenReviewed = new Map([
  ['apps/desktop/src/renderer/views/canvas-draft.ts', 'e8ec5f3a444e68141ecf0a1266a8eeb55da741e9f945bd27efd1ceaf0255ebb8'],
  ['apps/desktop/src/renderer/views/CanvasEditor.tsx', 'ef85974331b7f6a215ec83d7c8facf1d0d2b5c3425e6ebbe0359b2c7c21ebd16'],
  ['apps/desktop/src/renderer/views/ViewCanvas.tsx', 'a3e9f6d8807d429c16aefcd6a16c02bb5171a8056b83a24eb481cf96d78177e3'],
]);

function frozenChanges(source) {
  const original = frozenCanvasFiles.filter((file) => !frozenReviewed.has(file));
  const changed = git(source, ['diff', '--name-only', '-z', adoptionSource, '--', ...original]).split('\0').filter(Boolean);
  for (const [file, expected] of frozenReviewed) {
    const absolute = path.join(source, file);
    if (!existsSync(absolute) || createHash('sha256').update(readFileSync(absolute)).digest('hex') !== expected) changed.push(file);
  }
  return changed.map((file) => `  ${file} differs from its frozen source.`);
}

function captureRoot(argument) {
  if (!argument) throw new Error('Pass a dedicated Cloud checkout of the approved post-R0a source to --capture.');
  const dir = path.resolve(root, argument);
  if (dir === root || git(dir, ['rev-parse', 'HEAD']).trim() !== adoptionSource) {
    throw new Error(`Capture only from a separate checkout at ${adoptionSource}.`);
  }
  if (git(dir, ['diff', '--name-only', 'HEAD', '--']).trim() ||
      JSON.stringify(sourceFiles(dir)) !== JSON.stringify(sourceFiles(dir, adoptionSource))) {
    throw new Error('Capture requires the clean committed post-R0a source. Built dist and node_modules are outside the scanner scope.');
  }
  return dir;
}

async function scan(source, files) {
  const lint = await scanLint(source, files);
  const i18n = scanI18n(source, files);
  const boundaries = await scanBoundaries(source, files);
  const hooks = scanHooks(source, files);
  const rows = [...lint.findings, ...i18n.findings, ...boundaries.findings, ...hooks];
  console.log(JSON.stringify({ findings: tally(rows), boundaries: boundaries.stats, i18n: i18n.stats }, null, 2));
  return { rows, hard: [...lint.hard, ...i18n.hard, ...frozenChanges(source)] };
}

async function main(args) {
  const [mode, argument] = args;
  if (mode === '--changed' && args.length === 1) {
    const base = changeBase();
    const findings = [...await quickFindings(root, base, changedFiles(/./u, base)), ...scanDocPaths(root)];
    findings.push(...checkStructure({ root, base }), ...scanLocale(root, sourceFiles(root)));
    show('Changed-file guards', findings);
    return findings.length === 0;
  }
  if (![undefined, '--capture', '--prepare', '--i18n'].includes(mode) || args.length > (mode === '--capture' ? 2 : 1)) {
    throw new Error('Expected --changed, --capture <source checkout>, --prepare, --i18n or no arguments.');
  }
  const writeSnapshot = (data) => writeFileSync(path.join(root, baselineFile), JSON.stringify(data, null, 2) + '\n');
  if (mode === '--capture') {
    if (existsSync(path.join(root, baselineFile))) throw new Error('First capture cannot overwrite an existing working allowance.');
    const source = captureRoot(argument);
    const files = sourceFiles(source, adoptionSource);
    const { rows, hard } = await scan(source, files);
    hard.push(...legacyRendererCeiling(source, rows));
    show('Strict checks failed. Fix or resolve these before adopting the baseline', hard);
    if (hard.length) return false;
    const sizes = sizesAt(source, files);
    sizeReport(sizes, sizes);
    writeSnapshot(snapshot(rows, sizes));
    console.log(`Captured ${rows.length} findings from ${adoptionSource}. Review and commit ${baselineFile} separately.`);
    return true;
  }

  const base = resolvedBase(root);
  const trusted = trustedSnapshot(root, base);
  const wanted = mode === '--i18n' ? (row) => row.rule.startsWith('i18n/') : () => true;
  const files = sourceFiles(root);
  let actual;
  let hard;
  if (mode === '--i18n') {
    const i18n = scanI18n(root, files);
    actual = i18n.findings;
    hard = i18n.hard;
  } else {
    const scanned = await scan(root, files);
    actual = scanned.rows;
    hard = [...scanned.hard, ...scanWhy(root, base), ...scanCommandInput(root, files), ...scanSqlPlaceholders(root), ...scanDocPaths(root), ...scanLocale(root, files)];
    sizeReport(sizesAt(root, files), trusted.sizes);
    console.log('DEFERRED blanket max-params, dynamic i18n keys/interpolation and owner-only runtime checks.');
  }
  const preparing = mode === '--prepare';
  const proposed = preparing ? snapshot(actual, trusted.sizes) : workingSnapshot(root);
  if (JSON.stringify(proposed.sizes) !== JSON.stringify(trusted.sizes)) throw new Error('Keep the original informational size snapshot unchanged.');
  const result = compareDebt({
    actual, proposed: proposed.findings.filter(wanted), trusted: trusted.findings.filter(wanted), renames: exactRenames(root, base),
  });
  console.log(`Trusted guard base ${base}. ${actual.length} current findings in scope.`);
  show('Strict findings', hard);
  show('New or worsened findings', result.regressions);
  show('Allowance raised above trusted base', result.raised);
  show('Findings missing from the working allowance', result.missing);
  show('Stale or unreduced allowance', result.stale);
  let failed = hard.length > 0 || Object.values(result).some((rows) => rows.length);
  if (mode === '--i18n') return !failed;
  // Validate every ratchet before writing any baseline.
  const baselineWrites = [];
  for (const [title, ratchet] of [['Structure guard ratchet', checkStructure],
    ['Error lint ratchet', checkErrorRatchet], ['Storage ratchet', checkStorageRatchet]]) {
    let findings;
    try {
      findings = ratchet({ root, files, base, prepare: preparing, save: (write) => baselineWrites.push(write) });
    } catch (error) {
      findings = [String(error?.stack ?? error)];
    }
    show(title, findings);
    failed ||= findings.length > 0;
  }
  if (failed) return false;
  if (preparing) {
    for (const write of baselineWrites) write();
    writeSnapshot(proposed);
  }
  return true;
}

try {
  if (!await main(process.argv.slice(2))) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
