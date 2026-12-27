import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';

const allowlistPath = 'development/app-local-allowlist.json';
const agentPlugins = 'plugins/agent';
const rpcNames = new Set(['rpc.mjs', 'rpc.mts']);

function readEntries(path) {
  if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => !entry.isSymbolicLink() && entry.name !== 'node_modules');
}

function topLevelFolders(path) {
  return readEntries(path)
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${path}/${entry.name}`);
}

function* pluginRpcFiles(directory) {
  for (const entry of readEntries(directory)) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) yield* pluginRpcFiles(path);
    else if (entry.isFile() && rpcNames.has(entry.name)) yield path;
  }
}

const allowlist = JSON.parse(readFileSync(allowlistPath, 'utf8'));
const allowedPaths = new Set(allowlist.map((entry) => entry.path));
const hasAgentRoot = lstatSync('plugins', { throwIfNoEntry: false })?.isDirectory();
const guardedPaths = new Set([
  ...topLevelFolders('packages'),
  ...(hasAgentRoot ? topLevelFolders(agentPlugins) : []),
  ...(hasAgentRoot ? pluginRpcFiles(agentPlugins) : []),
]);

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

// Every exception says where the code goes. Only app-only code may stay without an end date.
const today = new Date().toISOString().slice(0, 10);
for (const { path, jiniGap, expires } of allowlist) {
  if (!jiniGap?.trim()) fail(`Empty jiniGap: ${path}. Write 'switch pending: <Jini entry>', 'missing in Jini: <what>' or 'app-only: <why>' in ${allowlistPath}.`);
  else if (!jiniGap.startsWith('app-only:') && !expires) fail(`Missing expires date: ${path}. Only app-only entries may omit it.`);
  if (expires && !(expires >= today)) fail(`Expired allowlist entry: ${path} (${expires}). Switch to Jini or ask the owner for a new date.`);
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
