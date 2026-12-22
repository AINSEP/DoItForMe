// Offline workflow: Codex/authors translate work packets; this command never contacts a service.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stagePlugin } from './plugins.mjs';
import { audit, catalogName, diagnoseTranslation, hashSource, readTranslations } from './audit.mjs';
import { localeCodes, root, sourceCatalogs, translationsRoot } from './catalogs.mjs';
import { writeRuntimeCatalogs } from './runtime-catalogs.mjs';

const args = process.argv.slice(2);
const argument = (name) => args[args.indexOf(name) + 1];

function exportPacket() {
  const locale = argument('--locale');
  if (!localeCodes.includes(locale) || locale === 'en') throw new Error('Choose a non-English --locale.');
  const glossary = readFileSync(path.join(root, 'development/i18n-glossary.md'), 'utf8');
  const issues = audit().find((row) => row.locale === locale).issues;
  const entries = issues.filter(({ kind }) => kind !== 'OBSOLETE').map((issue) => ({ ...issue, text: '', source: hashSource(issue.key) }));
  writeFileSync(argument('--export'), `${JSON.stringify({ version: 1, locale, glossary, instructions: 'Translate concise UI copy. Preserve brands and placeholder names/counts. Review glossary. Do not translate technical identifiers.', entries }, null, 2)}\n`);
  console.log(`Exported ${entries.length} entries for ${locale}.`);
}

function importPacket() {
  const packet = JSON.parse(readFileSync(argument('--import'), 'utf8'));
  if (!Array.isArray(packet.entries) || packet.version !== 1 || !localeCodes.includes(packet.locale) || packet.locale === 'en') throw new Error('Invalid packet locale/version.');
  const staged = new Map();
  const catalogs = sourceCatalogs();
  for (const entry of packet.entries) stageEntry(packet.locale, entry, staged, catalogs);
  for (const [file, entries] of staged) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(entries, null, 2)}\n`);
  }
  writeRuntimeCatalogs();
  console.log(`Imported ${packet.entries.length} reviewed entries for ${packet.locale}.`);
}

function stageEntry(locale, entry, staged, catalogs) {
  const source = catalogs.find(({ file }) => catalogName(file) === entry.catalog);
  if (!source || !Object.hasOwn(source.messages, entry.key)) throw new Error(`Unknown source: ${entry.catalog}: ${entry.key}`);
  const issue = diagnoseTranslation(locale, entry.key, entry);
  if (issue) throw new Error(`${issue}: ${entry.key}`);
  if (entry.catalog.endsWith('-plugin-i18n')) {
    stagePlugin(locale, entry.catalog, entry.key, entry, staged);
    return;
  }
  const file = path.join(translationsRoot, locale, `${entry.catalog}.json`);
  const entries = staged.get(file) ?? readTranslations(locale, entry.catalog);
  entries[entry.key] = { text: entry.text, source: entry.source };
  staged.set(file, entries);
}

function report() {
  const rows = audit();
  for (const row of rows) {
    const counts = Object.fromEntries(['MISSING', 'STALE', 'PLACEHOLDER', 'GLOSSARY', 'IDENTICAL', 'OBSOLETE'].map((kind) => [kind, row.issues.filter((issue) => issue.kind === kind).length]));
    console.log(`${row.locale.padEnd(5)} ${row.translated}/${row.total} (${(100 * row.translated / row.total).toFixed(1)}%) ${JSON.stringify(counts)}`);
    if (args.includes('--details')) console.log(JSON.stringify(row.issues, null, 2));
  }
  if (args.includes('--check') && rows.some(({ issues }) => issues.length)) process.exitCode = 1;
}

if (args.includes('--export')) exportPacket();
else if (args.includes('--import')) importPacket();
else if (args.includes('--generate')) writeRuntimeCatalogs();
else report();
