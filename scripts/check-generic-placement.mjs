import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';

const allowlistPath = 'development/app-local-allowlist.json';
const agentPlugins = 'plugins/agent';
const rpcNames = new Set(['rpc.mjs', 'rpc.mts']);

function readEntries(path, recursive = false) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true, recursive });
}

function topLevelFolders(path) {
  return readEntries(path)
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${path}/${entry.name}`);
}

function pluginRpcFiles() {
  return readEntries(agentPlugins, true)
    .filter((entry) => rpcNames.has(entry.name) && !entry.isDirectory())
    .map((entry) => `${relative('.', entry.parentPath).split(sep).join('/')}/${entry.name}`);
}

const allowlist = JSON.parse(readFileSync(allowlistPath, 'utf8'));
const allowedPaths = new Set(allowlist.map((entry) => entry.path));
const guardedPaths = new Set([
  ...topLevelFolders('packages'),
  ...topLevelFolders(agentPlugins),
  ...pluginRpcFiles(),
]);

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

for (const path of [...guardedPaths].sort()) {
  if (!allowedPaths.has(path)) {
    fail(`Unallowlisted path: ${path}. Check @jini-ai capabilities and document any app-local exception with a reason and JINI GAP in ${allowlistPath}.`);
  }
}

for (const path of allowedPaths) {
  if (!guardedPaths.has(path) || !existsSync(path)) {
    fail(`Stale allowlist entry: ${path}. Remove it from ${allowlistPath}.`);
  }
}
