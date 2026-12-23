import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync, realpathSync } from 'node:fs';
import type { Stats } from 'node:fs';
import path from 'node:path';
import type { SkillFinding } from '@difm/contracts';
import { inspectSkillText } from '../../core/skills/findings.ts';
import { insideSkillBoundary, sameFile } from './file-policy.ts';

const maxEntries = 80;
const maxFileBytes = 128 * 1024;
const maxBytes = 512 * 1024;

type Review = { entries: number; bytes: number; deadline: number; findings: Set<SkillFinding> };

function hasBudget(review: Review) {
  return review.entries < maxEntries && review.bytes < maxBytes && performance.now() < review.deadline;
}

function singleRegularFile(info: Stats) {
  return info.isFile() && info.nlink === 1;
}

function inspectFile(file: string, name: string, review: Review) {
  const expected = lstatSync(file);
  if (!singleRegularFile(expected) || expected.size > maxFileBytes || expected.size >= maxBytes - review.bytes) {
    inspectText(review, name, '', false);
    review.findings.add('incomplete');
    return;
  }
  const handle = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const opened = fstatSync(handle);
    if (!singleRegularFile(opened) || !sameFile(expected, opened)) {
      review.findings.add('incomplete');
      return;
    }
    const buffer = Buffer.alloc(expected.size + 1);
    const count = readSync(handle, buffer);
    review.bytes += count;
    if (count !== expected.size) review.findings.add('incomplete');
    inspectText(review, name, buffer.toString('utf8', 0, count), Boolean(opened.mode & 0o111));
  } finally { closeSync(handle); }
}

function inspectText(review: Review, file: string, text: string, executable: boolean) {
  for (const finding of inspectSkillText({ file, text, executable })) review.findings.add(finding);
}

function inspectDirectory(root: string, directory: string, review: Review) {
  if (!lstatSync(directory).isDirectory()) {
    review.findings.add('incomplete');
    return;
  }
  const entries = opendirSync(directory);
  try {
    for (let entry = entries.readSync(); entry; entry = entries.readSync()) {
      if (!hasBudget(review)) { review.findings.add('incomplete'); break; }
      review.entries++;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) inspectDirectory(root, file, review);
      else inspectFile(file, path.relative(root, file), review);
    }
  } finally { entries.closeSync(); }
}

export function inspectSkillFolder(directory: string, deadline = performance.now() + 50, boundary = directory): SkillFinding[] {
  const review: Review = { entries: 0, bytes: 0, deadline, findings: new Set() };
  try {
    if (hasBudget(review) && insideSkillBoundary(realpathSync(boundary), realpathSync(directory))) inspectDirectory(directory, directory, review);
    else review.findings.add('incomplete');
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    review.findings.add('incomplete');
  }
  return [...review.findings].sort();
}

// Package staging has already read and validated archive paths using the shared reader.
export function inspectSkillArchive(files: ReadonlyMap<string, Buffer>): SkillFinding[] | undefined {
  const review: Review = { entries: 0, bytes: 0, deadline: performance.now() + 50, findings: new Set() };
  for (const [name, bytes] of files) {
    if (!name.startsWith('skills/')) continue;
    if (!hasBudget(review)) { review.findings.add('incomplete'); break; }
    review.entries++;
    const withinLimit = bytes.length <= maxFileBytes && bytes.length <= maxBytes - review.bytes;
    if (!withinLimit) review.findings.add('incomplete');
    const text = withinLimit ? bytes.toString('utf8') : '';
    if (withinLimit) review.bytes += bytes.length;
    inspectText(review, name, text, false);
  }
  if (review.entries) return [...review.findings].sort();
}
