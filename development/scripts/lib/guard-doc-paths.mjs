import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { git } from './guard-source.mjs';

const posix = path.posix;
// Current architecture docs only. Dated reports, plans, proposals and job briefs are history and stay out.
const listed = [
  'AGENTS.md', 'README.md', 'docs/README.md', 'docs/INTERNATIONALIZATION.md', 'docs/ag-ui.md',
  'development/README.md', 'development/ci.md', 'development/codex-cloud.md', 'development/demo-data.md',
  'development/design-system.md', 'development/quality/guards.md', 'development/rolling-backups.md',
  'development/demo-coverage/README.md', 'development/test-library/README.md', 'development/tool-coverage/README.md',
  'evals/README.md',
];
const packageReadme = /^(?:apps|features|packages|plugins)\/(?:(?!skills\/)[^/]+\/)*README\.md$/u;
// Inline code counts as a path only in this shape: no spaces, globs or placeholders.
const pathShape = /^[\w@.+-]+(?:\/[\w@.+[\]-]+)*\/?(?::\d+(?:-\d+)?)?$/u;
const built = /(?:^|\/)(?:node_modules|dist|\.difm-integration)(?:\/|$)/u;

const bare = (target) => target.replace(/(?:#.*|:\d+(?:-\d+)?(?::\d+)?)$/u, '').replace(/\/+$/u, '');

/** Link targets and path-shaped inline code outside fenced blocks, as written. */
export function citedPaths(text) {
  const cited = [];
  let fenced = false;
  for (const [index, row] of text.split('\n').entries()) {
    if (row.trimStart().startsWith('```')) { fenced = !fenced; continue; }
    if (fenced) continue;
    const line = index + 1;
    for (const [, target] of row.replace(/`[^`]*`/gu, '').matchAll(/\]\(<?([^)>\s]+)/gu)) {
      if (!/^(?:[a-z][\w+.-]*:|#|\/)/iu.test(target)) cited.push({ target, line, link: true });
    }
    // A leading "./" in inline code names a package export such as ./tools, not a folder.
    for (const [, target] of row.matchAll(/`([^`]+)`/gu)) {
      if (target.includes('/') && !target.startsWith('./') && pathShape.test(target)) cited.push({ target, line, link: false });
    }
  }
  return cited;
}

function knownPaths(files) {
  const known = new Set(['.']);
  for (const file of files) {
    for (let entry = file; entry && !known.has(entry); entry = posix.dirname(entry)) known.add(entry);
  }
  return known;
}

/** Inline code is a claim about this repo only when it starts at a real root or neighbouring entry. */
function exists({ target, link }, folder, known) {
  const cited = bare(target);
  if (!cited || built.test(cited)) return true;
  const local = posix.join(folder, cited);
  if (link) return known.has(local);
  const first = cited.split('/')[0];
  const claimed = first === '..' || known.has(first) || known.has(posix.join(folder, first));
  return !claimed || known.has(local) || known.has(posix.normalize(cited));
}

export function missingDocPaths(docs, files) {
  const known = knownPaths(files);
  return docs.flatMap(({ file, text }) => citedPaths(text)
    .filter((entry) => !exists(entry, posix.dirname(file), known))
    .map(({ target, line }) => `  ${file}:${line} cites a missing path: ${target}`));
}

export function scanDocPaths(root) {
  const files = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0')
    .filter((file) => file && existsSync(path.join(root, file)));
  const present = new Set(files);
  const docs = [...new Set([...listed, ...files.filter((file) => packageReadme.test(file))])];
  const absent = docs.filter((file) => !present.has(file)).map((file) => `  ${file} is a checked doc that no longer exists.`);
  const read = docs.filter((file) => present.has(file)).map((file) => ({ file, text: readFileSync(path.join(root, file), 'utf8') }));
  return [...absent, ...missingDocPaths(read, files)];
}
