import { createHash } from 'node:crypto';
import { extractComments } from './guard-why-lexer.mjs';
import { code, finding, git, readSource, sourceFiles } from './guard-source.mjs';

// Rationale classification is adapted from Jini's why-comments guard.
const DIRECTIVE_LINE = /^(eslint(-[a-z]+)*\b|@ts-(ignore|expect-error|nocheck|check)\b|istanbul\s|c8\s|v8\s|prettier-ignore\b|@?vitest-environment\b|@jest-environment\b|biome-ignore\b|#(end)?region\b|\/\s*<reference\b|#?\s?sourceMappingURL=|@preserve\b|@vite-ignore\b|webpack[A-Z]\w*:|jscpd:|knip:)/i;
const LICENSE_TEXT = /\b(copyright|spdx-license-identifier|licensed under|all rights reserved|permission is hereby granted)\b/i;
const CODE_LINE = [
  /^(const|let|var)\s+[\w${[]+\s*(=|:|;)/,
  /^import\s.+\sfrom\s|^import\s*['"{]/,
  /^export\s+(const|let|function|async|default|class|type|interface|enum|\{|\*)/,
  /^(if|for|while|switch|catch)\s*\(/,
  /^return\b.*;$|^return\s*[([{<]/,
  /^(await|throw new)\s/,
  /^[})\]]+[;,)]*$/,
  /^[\w$.[\]]+\(.*\)[;,]?$/,
  /[;{]$|=>\s*\{?$|^\}\)?;$/,
];
const MIN_WORDS = 4;

/** Strips comment markers per line and returns the readable lines of a raw comment block. */
export function commentLines(raw) {
  return raw
    .split('\n')
    .map(line => line.replace(/^\s*(\/\*+|\*+\/|\/\/+|\*+(?!\/))/, '').replace(/\*+\/\s*$/, '').trim());
}

/** Lowercase, marker-free, whitespace-collapsed text: rewrapping or re-indenting a comment never changes it. */
export function normalizeText(text) {
  return text
    .replace(/^[ \t]*\*+(?!\/)/gm, ' ')
    .replace(/\/\*+|\*+\/|\/\/+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function blockId(normalized) {
  return createHash('sha1').update(normalized).digest('hex').slice(0, 12);
}

function looksLikeCode(lines) {
  const filled = lines.filter(Boolean);
  if (filled.length === 0) return false;
  const code = filled.filter(line => CODE_LINE.some(pattern => pattern.test(line))).length;
  return code / filled.length >= 0.5;
}

function wordCount(normalized) {
  return normalized.split(' ').filter(token => /[a-z0-9]/.test(token)).length;
}

/**
 * Returns the block's identity, or the reason it is exempt from the rule.
 * @returns {{skip: string} | {normalized: string, id: string}}
 */
export function classifyBlock(raw) {
  const lines = commentLines(raw);
  const kept = lines.filter(line => !DIRECTIVE_LINE.test(line));
  if (kept.join(' ').trim() === '') return { skip: 'directive' };
  if (LICENSE_TEXT.test(kept.join(' '))) return { skip: 'license' };
  const normalized = normalizeText(kept.join('\n'));
  if (wordCount(normalized) < MIN_WORDS) return { skip: 'label' };
  if (looksLikeCode(kept)) return { skip: 'commented-out code' };
  return { normalized, id: blockId(normalized) };
}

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

export function scanWhy(root, base, workingFiles) {
  const target = workingFiles ? [] : ['HEAD'];
  const files = new Set(sourceFiles(root, base).filter((file) => code.test(file) || /\.d\.[cm]?ts$/u.test(file)));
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
  if (!removed.length) return [];
  const corpus = workingFiles
    ? new Map(workingFiles.filter((file) => code.test(file)).map((file) => [file, readSource(root, file)]))
    : committedCorpus(root, 'HEAD', sourceFiles(root, 'HEAD').filter((file) => code.test(file)));
  const surviving = new Set([...corpus.values()].flatMap((source) => rationale(source).map(({ normalized }) => normalized)));
  return removed.filter(({ normalized }) => !surviving.has(normalized)).map(({ file, id, line, normalized }) =>
    finding('why/lost-rationale', file, id, { line, message: `Preserve this rationale in maintained source: ${normalized}` }));
}
