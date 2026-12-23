import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync, realpathSync } from 'node:fs';
import type { Dirent, Stats } from 'node:fs';
import path from 'node:path';
import type { SkillFinding } from '@difm/contracts';
import { inspectSkillText } from '../../core/skills/findings.ts';
import { insideSkillBoundary, sameFile } from './file-policy.ts';

const maxEntries = 80;
const maxArchivePaths = 640;
const maxFileBytes = 128 * 1024;
const maxBytes = 512 * 1024;

type Review = { entries: number; bytes: number; findings: Set<SkillFinding> };

function hasBudget(review: Review) {
  return review.entries < maxEntries && review.bytes < maxBytes;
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

function boundedDirectory(directory: string, remaining: number) {
  if (!lstatSync(directory).isDirectory()) return undefined;
  const entries = opendirSync(directory);
  const found: Dirent[] = [];
  try {
    for (let entry = entries.readSync(); entry; entry = entries.readSync()) {
      // Skip an overflowing directory as a whole. Its enumeration order is filesystem-dependent.
      if (found.length >= remaining) return undefined;
      found.push(entry);
    }
  } finally { entries.closeSync(); }
  return found.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name));
}

function inspectDirectory(root: string, directory: string, review: Review) {
  const entries = boundedDirectory(directory, maxEntries - review.entries);
  if (!entries) { review.findings.add('incomplete'); return; }
  for (const entry of entries) {
    if (!hasBudget(review)) { review.findings.add('incomplete'); break; }
    review.entries++;
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) inspectDirectory(root, file, review);
    else inspectFile(file, path.relative(root, file), review);
  }
}

export function inspectSkillFolder(directory: string, boundary = directory): SkillFinding[] {
  const review: Review = { entries: 0, bytes: 0, findings: new Set() };
  try {
    if (hasBudget(review) && insideSkillBoundary(realpathSync(boundary), realpathSync(directory))) inspectDirectory(directory, directory, review);
    else review.findings.add('incomplete');
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    review.findings.add('incomplete');
  }
  return [...review.findings].sort();
}

function inspectArchiveEntry(review: Review, name: string, bytes: Buffer) {
  const withinLimit = bytes.length <= maxFileBytes && bytes.length <= maxBytes - review.bytes;
  if (!withinLimit) review.findings.add('incomplete');
  else review.bytes += bytes.length;
  inspectText(review, name, withinLimit ? bytes.toString('utf8') : '', false);
}

// Package staging has already read and validated archive paths using the shared reader.
export function inspectSkillArchive(files: ReadonlyMap<string, Buffer>): SkillFinding[] | undefined {
  if (files.size > maxArchivePaths) return ['incomplete'];
  const review: Review = { entries: 0, bytes: 0, findings: new Set() };
  const names = [...files.keys()].filter((name) => name.startsWith('skills/')).sort();
  for (const name of names) {
    const bytes = files.get(name)!;
    if (!hasBudget(review)) { review.findings.add('incomplete'); break; }
    review.entries++;
    inspectArchiveEntry(review, name, bytes);
  }
  if (names.length || review.findings.size) return [...review.findings].sort();
}
