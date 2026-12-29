import { existsSync } from 'node:fs';
import path from 'node:path';
import { classifyBlock, extractComments, normalizeText } from '@jini-ai/devops/host-checks';
import { code, finding, git, readSource, sourceFiles } from './guard-source.mjs';

export { normalizeText };

function committedCorpus(root, ref, files) {
  if (files.length === 0) return new Map();
  const input = Buffer.from(files.map((file) => `${ref}:${file}\n`).join(''), 'utf8');
  const output = git(root, ['cat-file', '--batch'], { encoding: 'buffer', input });
  const result = new Map();
  let pos = 0;
  for (const file of files) {
    const eol = output.indexOf(10, pos);
    const match = / blob (\d+)$/u.exec(output.toString('utf8', pos, eol));
    if (!match) throw new Error(`Cannot read committed rationale source ${ref}:${file}`);
    const size = Number(match[1]);
    result.set(file, output.toString('utf8', eol + 1, eol + 1 + size));
    pos = eol + size + 2;
  }
  return result;
}

function rationale(source) {
  return extractComments(source).flatMap((block) => {
    const identity = classifyBlock(block.text);
    return identity.skip ? [] : [{ ...identity, line: block.startLine }];
  });
}

export const rewordingsFile = 'development/quality/why-rewordings.json';

function texts(source = '') {
  return new Set(rationale(source).map(({ normalized }) => normalized));
}

export function rationaleChanges(before, after) {
  const previous = texts(before);
  const current = texts(after);
  return { removed: previous.difference(current), added: current.difference(previous) };
}

function entryKey({ file, from, to }) {
  return JSON.stringify([file, from, to]);
}

export function readRewordings(root, ref) {
  const contents = ref
    ? (git(root, ['ls-tree', ref, '--', rewordingsFile]).trim()
      ? git(root, ['show', `${ref}:${rewordingsFile}`]) : '[]')
    : (existsSync(path.join(root, rewordingsFile)) ? readSource(root, rewordingsFile) : '[]');
  const entries = JSON.parse(contents);
  if (!Array.isArray(entries)) throw new Error(`Expected an array in ${rewordingsFile}.`);
  const sources = new Set();
  const targets = new Set();
  for (const entry of entries) {
    if (!entry || Object.keys(entry).length !== 3 || typeof entry.file !== 'string' ||
        ![entry.from, entry.to].every((text) => typeof text === 'string' && text && text === normalizeText(text)) ||
        entry.from === entry.to) {
      throw new Error(`Invalid rationale rewording in ${rewordingsFile}. Expected { file, from, to } with distinct normalized text.`);
    }
    const source = JSON.stringify([entry.file, entry.from]);
    const target = JSON.stringify([entry.file, entry.to]);
    if (sources.has(source) || targets.has(target)) {
      throw new Error(`Duplicate rationale source or target for ${entry.file} in ${rewordingsFile}.`);
    }
    sources.add(source);
    targets.add(target);
  }
  return entries;
}

function reviewRewordings(root, base, working, baseFiles) {
  const entries = readRewordings(root, working ? undefined : 'HEAD');
  const accepted = new Map();
  const stale = [];
  if (!entries.length) return { accepted, stale };
  const trusted = new Set(readRewordings(root, base).map(entryKey));
  const files = new Set(entries.map(({ file }) => file));
  const currentFiles = sourceFiles(root, working ? undefined : 'HEAD')
    .filter((file) => code.test(file) && files.has(file));
  const current = working
    ? new Map(currentFiles.map((file) => [file, readSource(root, file)]))
    : committedCorpus(root, 'HEAD', currentFiles);
  const previous = committedCorpus(root, base, [...files].filter((file) => baseFiles.has(file)));
  for (const entry of entries) {
    const { file, from, to } = entry;
    const live = texts(current.get(file));
    const { added, removed } = rationaleChanges(previous.get(file), current.get(file));
    if (live.has(to) && !live.has(from) && (trusted.has(entryKey(entry)) || (removed.has(from) && added.has(to)))) {
      if (!accepted.has(file)) accepted.set(file, new Set());
      accepted.get(file).add(from);
    } else {
      stale.push(finding('why/stale-rewording', rewordingsFile, entryKey(entry), {
        message: `Remove or correct the stale rewording for ${file}: "${from}" → "${to}"`,
      }));
    }
  }
  return { accepted, stale };
}

export function scanWhy(root, base, workingFiles) {
  const target = workingFiles ? [] : ['HEAD'];
  const files = new Set(sourceFiles(root, base).filter((file) => code.test(file) || /\.d\.[cm]?ts$/u.test(file)));
  const { accepted, stale } = reviewRewordings(root, base, Boolean(workingFiles), files);
  // A file deleted outright takes the code its comments explained with it, so its rationale is not lost.
  // Rename detection stays on here: renaming a file and dropping its comments is still a finding.
  const deleted = new Set(git(root, ['diff', '--name-only', '-z', '--diff-filter=D', '-M', base, ...target, '--']).split('\0'));
  const changed = git(root, ['diff', '--name-only', '-z', '--no-renames', base, ...target, '--'])
    .split('\0').filter((file) => files.has(file) && !deleted.has(file));
  const selected = new Set(workingFiles);
  if (workingFiles) {
    const moves = git(root, ['diff', '--name-status', '-z', '--diff-filter=R', '-M', base, '--']).split('\0');
    for (let i = 0; i + 2 < moves.length; i += 3) {
      if (selected.has(moves[i + 2])) selected.add(moves[i + 1]);
    }
  }
  const removed = [...committedCorpus(root, base, workingFiles ? changed.filter((file) => selected.has(file)) : changed)].flatMap(([file, source]) =>
    rationale(source).map((row) => ({ ...row, file })));
  if (!removed.length) return stale;
  const corpus = workingFiles
    ? new Map(workingFiles.filter((file) => code.test(file)).map((file) => [file, readSource(root, file)]))
    : committedCorpus(root, 'HEAD', sourceFiles(root, 'HEAD').filter((file) => code.test(file)));
  const surviving = new Set([...corpus.values()].flatMap((source) => rationale(source).map(({ normalized }) => normalized)));
  const lost = removed.filter(({ file, normalized }) => !surviving.has(normalized) && !accepted.get(file)?.has(normalized))
    .map(({ file, id, line, normalized }) =>
      finding('why/lost-rationale', file, id, { line, message: `Preserve this rationale in maintained source: ${normalized}` }));
  return [...stale, ...lost];
}
