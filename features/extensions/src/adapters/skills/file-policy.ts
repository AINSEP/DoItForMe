import { filesystemProbeFailed } from '../failures.ts';
import { lstatSync, realpathSync, statSync, type Stats } from 'node:fs';
import path from 'node:path';

const windows = process.platform === 'win32';
const separator = windows ? /[\\/]/u : /\//u;
const keyNames = new Set(['secrets-master.hex', 'app-vault-key.hex', 'vault.key']);
const databaseName = /\.(?:db|sqlite3?)(?:-(?:wal|shm|journal|mj[\w-]*))?$/u;

export class SkillFileError extends Error {}

export function fileFailure(error: unknown): never {
  if (error instanceof SkillFileError) throw error;
  throw new SkillFileError('Do It For Me could not access the local file or folder. Check that it exists and is accessible.');
}

function windowsSegment(name: string) {
  if (!name || name === '.' || name === '..') return true;
  return !/[:<>"|?*\u0001-\u001f]|[. ]$/u.test(name)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(name);
}

export function isLocalPath(file: string) {
  if (file.includes('\0') || !path.isAbsolute(file)) return false;
  // Require a drive-qualified path on Windows. Exclude UNC/device paths, streams, and ambiguous basenames.
  return !windows || (/^[a-z]:[\\/]/iu.test(file) && file.slice(3).split(separator).every(windowsSegment));
}

function pathKey(file: string) {
  if (process.platform === 'darwin') return file.normalize('NFD').toLowerCase();
  return windows ? file.toLowerCase() : file;
}

export function insideSkillBoundary(root: string, file: string) {
  const relative = path.relative(pathKey(root), pathKey(file));
  return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function protectedName(segment: string) {
  const name = segment.toLowerCase();
  return keyNames.has(name) || databaseName.test(name);
}

function publicPath(file: string, roots: string[]) {
  return isLocalPath(file) && !roots.some((root) => insideSkillBoundary(root, file)) && !file.split(separator).some(protectedName);
}

function assertPublic(file: string, roots: string[]) {
  if (!publicPath(file, roots)) throw new SkillFileError('Skills cannot access protected app data, vault keys, or database files.');
}

export function fileIdentity(info: Stats | undefined) {
  return info && [info.dev, info.ino];
}

function resolveTarget(request: string, roots: string[]) {
  assertPublic(path.resolve(request), roots);
  // Resolve the original parent so POSIX `..` after a symlink follows filesystem semantics.
  const parent = realpathSync.native(path.dirname(request));
  assertPublic(parent, roots);
  const candidate = path.join(parent, path.basename(request));
  assertPublic(candidate, roots);
  const info = lstatSync(candidate, { throwIfNoEntry: false });
  if (info?.isSymbolicLink() || (info?.isFile() && info.nlink !== 1)) {
    throw new SkillFileError('Choose a file or folder directly. Skills cannot access symbolic links or multiply linked files.');
  }
  // Native realpath also resolves filesystem aliases, such as Windows short names, for existing targets.
  const file = info ? realpathSync.native(candidate) : candidate;
  assertPublic(file, roots);
  const parentInfo = statSync(parent);
  return { file, info, parent, parentInfo, revision: JSON.stringify([file, fileIdentity(parentInfo), fileIdentity(info)]) };
}

export type SkillFileTarget = ReturnType<typeof resolveTarget>;

export function sameFile(expected: Stats | undefined, actual: Stats | undefined) {
  return expected !== undefined && actual !== undefined && expected.dev === actual.dev && expected.ino === actual.ino;
}

export function bindSkillFilePolicy(userData: string) {
  const roots = [path.resolve(userData), realpathSync.native(userData)];
  return {
    resolve(file: string) {
      try {
        if (!isLocalPath(file)) throw new SkillFileError('Enter an absolute local path.');
        return resolveTarget(file, roots);
      } catch (error) { return fileFailure(error); }
    },
    visible({ file, link }: { file: string; link: boolean }) {
      if (!publicPath(file, roots)) return false;
      if (!link) return true;
      try { return publicPath(realpathSync.native(file), roots); }
      catch (error) { if (filesystemProbeFailed(error)) return false; throw error; }
    },
  };
}
