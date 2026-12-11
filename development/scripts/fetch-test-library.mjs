import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, readFile, realpath, rmdir, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const manifestUrl = new URL('../test-library/manifest.json', import.meta.url);
const maxBytes = 1_500_000_000;
const userAgent = 'DIFM-Test-Library/1.0 (https://github.com/AINSEP/DoItForMe)';

function isWithin(parent, path) {
  const difference = relative(parent, path);
  return !isAbsolute(difference) && difference !== '..' && !difference.startsWith(`..${sep}`);
}

function isPublicUrl(value) {
  if (typeof value !== 'string') return false;
  const url = URL.parse(value);
  return url?.protocol === 'https:' && !url.username && !url.password && !url.hash;
}

function validateManifest(items) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('Manifest must be a nonempty array.');
  const ids = new Set();
  const unverified = [];
  let total = 0;
  for (const { id, url, bytes, sha256 } of items) {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]*\.(?:pdf|html|jpg|jpeg|png|tif|tiff|docx|xlsx|pptx|csv)$/u.test(id) || ids.has(id)) {
      throw new Error(`Invalid or duplicate filename: ${id}`);
    }
    if (!isPublicUrl(url)) throw new Error(`Invalid HTTPS URL: ${id}`);
    ids.add(id);
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || !/^[a-f0-9]{64}$/u.test(sha256)) {
      unverified.push(id);
      continue;
    }
    total += bytes;
  }
  if (unverified.length) throw new Error(`${unverified.length} manifest entries lack valid SHA-256 and size pins: ${unverified.join(', ')}.`);
  if (total >= maxBytes) throw new Error(`Manifest exceeds the download budget: ${total} bytes.`);
  return total;
}

async function libraryDirectory() {
  const home = await realpath(homedir());
  const directory = join(home, 'DIFM-test-library');
  const repo = await realpath(fileURLToPath(new URL('../../', import.meta.url)));
  const existing = await statEntry(directory);
  if (existing && !existing.isDirectory()) throw new Error('The library directory must be a real directory, not a symlink or other file.');
  if (isWithin(repo, existing ? await realpath(directory) : directory)) {
    throw new Error('The library must be outside the repository.');
  }
  // A second checkout or linked worktree may be outside this script's repository root.
  for (let parent = directory; ; parent = dirname(parent)) {
    if (await statEntry(join(parent, '.git'))) throw new Error('The library must be outside any Git worktree.');
    if (dirname(parent) === parent) break;
  }
  if (!existing) await mkdir(directory, { mode: 0o700 });
  return directory;
}

function statEntry(file) {
  return lstat(file).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
}

async function verifiedCache(file, item) {
  const entry = await statEntry(file);
  if (!entry) return false;
  if (!entry.isFile()) throw new Error('Existing destination is not a regular file.');
  if (entry.size !== item.bytes) throw new Error('Existing file has a different size. Move it aside and retry.');
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  if (hash.digest('hex') !== item.sha256) throw new Error('Existing file has a different SHA-256. Move it aside and retry.');
  return true;
}

async function download(item, directory) {
  const file = join(directory, item.id);
  if (await verifiedCache(file, item)) return 'cached';
  const staging = await mkdtemp(join(directory, '.fetch-'));
  const temporary = join(staging, item.id);
  try {
    await downloadVerified(item, temporary);
    try {
      await link(temporary, file);
    } catch (error) {
      if (error.code === 'EEXIST' && await verifiedCache(file, item)) return 'cached';
      throw error;
    }
    return 'downloaded';
  } finally {
    await unlink(temporary).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    await rmdir(staging);
  }
}

async function fetchDocument(url) {
  const request = () => fetch(url, {
    signal: AbortSignal.timeout(180_000),
    headers: { 'User-Agent': userAgent },
  });
  const response = await request();
  if (response.status !== 429 && response.status !== 503) return response;
  const retryAfter = response.headers.get('retry-after');
  const waitMs = !retryAfter ? 2_000 : /^\d+$/u.test(retryAfter)
    ? Number(retryAfter) * 1_000 : Date.parse(retryAfter) - Date.now();
  if (waitMs > 30_000) return response;
  await response.body?.cancel();
  await delay(Number.isFinite(waitMs) ? Math.max(waitMs, 0) : 2_000);
  return request();
}

async function downloadVerified(item, file) {
  const response = await fetchDocument(item.url);
  if (!response.ok || !response.body || !isPublicUrl(response.url)) {
    await response.body?.cancel();
    throw new Error(`Unexpected response: HTTP ${response.status} from ${response.url}`);
  }
  const hash = createHash('sha256');
  let bytes = 0;
  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > item.bytes) return callback(new Error(`Response exceeds ${item.bytes} pinned bytes.`));
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  await pipeline(response.body, meter, createWriteStream(file, { flags: 'wx', mode: 0o600 }));
  if (bytes !== item.bytes) throw new Error(`Expected ${item.bytes} bytes, got ${bytes}.`);
  const digest = hash.digest('hex');
  if (digest !== item.sha256) throw new Error(`SHA-256 mismatch: got ${digest}.`);
}

async function main() {
  const items = JSON.parse(await readFile(manifestUrl, 'utf8'));
  const total = validateManifest(items);
  const directory = await libraryDirectory();
  const counts = { downloaded: 0, cached: 0, failed: 0 };
  const itemsByOrigin = Map.groupBy(items, (item) => new URL(item.url).origin);
  const queue = itemsByOrigin.values();
  async function worker() {
    for (const group of queue) {
      await downloadGroup(group);
    }
  }
  async function downloadGroup(group) {
    // Serialize downloads to any one publisher while up to four publishers run in parallel.
    for (const item of group) {
      try {
        const result = await download(item, directory);
        counts[result] += 1;
        console.log(`${result}  ${item.id}  ${item.bytes} bytes`);
      } catch (error) {
        counts.failed += 1;
        const cause = error.cause?.message;
        console.error(`failed  ${item.id}: ${error.message}${cause ? ` (${cause})` : ''}`);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log(`${directory} — ${counts.downloaded} downloaded, ${counts.cached} cached, ${counts.failed} failed (${total} manifest bytes)`);
  if (counts.failed) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
