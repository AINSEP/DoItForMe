import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { changeBase, root } from '../../scripts/changed-files.mjs';
import { code, git, readSource, sourceFiles } from './lib/guard-source.mjs';
import { normalizeText, rationaleChanges, readRewordings, rewordingsFile } from './lib/guard-why.mjs';

function record([input, ...pair]) {
  if (!input || (pair.length !== 0 && pair.length !== 2)) {
    throw new Error('Usage: pnpm why:reword <file> ["old comment" "new comment"]');
  }
  const file = path.relative(root, path.resolve(input));
  const base = changeBase();
  if (!code.test(file) || !sourceFiles(root, base).includes(file) || !sourceFiles(root).includes(file)) {
    throw new Error(`Expected a maintained source file present in the base and working tree: ${file}`);
  }

  const { removed, added } = rationaleChanges(git(root, ['show', `${base}:${file}`]), readSource(root, file));
  const entries = readRewordings(root);
  const sameFile = entries.filter((entry) => entry.file === file);
  const oldTexts = [...removed].filter((text) => !sameFile.some((entry) => entry.from === text && added.has(entry.to)));
  const newTexts = [...added].filter((text) => !sameFile.some((entry) => entry.to === text && removed.has(entry.from)));
  if (!pair.length && !oldTexts.length && !newTexts.length) {
    console.log(`No unrecorded rationale rewording in ${file}.`);
    return;
  }
  if (!pair.length && (oldTexts.length !== 1 || newTexts.length !== 1)) {
    throw new Error(`Pass the old and new comments explicitly.\nRemoved: ${JSON.stringify(oldTexts)}\nAdded: ${JSON.stringify(newTexts)}`);
  }
  const [from, to] = pair.length ? pair.map(normalizeText) : [oldTexts[0], newTexts[0]];
  if (!removed.has(from) || !added.has(to)) {
    throw new Error(`The old comment must be removed and the new comment added in ${file}.`);
  }
  if (sameFile.some((entry) => entry.from === from && entry.to === to)) return;
  if (sameFile.some((entry) => entry.to === to)) {
    throw new Error(`This replacement is already recorded for another rationale in ${file}.`);
  }
  const updated = entries.filter((entry) => entry.file !== file ||
    (entry.to !== from && entry.from !== from));
  updated.push({ file, from, to });
  writeFileSync(path.join(root, rewordingsFile), JSON.stringify(updated, null, 2) + '\n');
  console.log(`Recorded a rewording in ${rewordingsFile}. Review it with the source diff.`);
}

try {
  record(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
