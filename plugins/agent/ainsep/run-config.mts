import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type Launch = { command: string; args: [string, 'mcp'] };
export const serverName = 'ainsep-browser';

export function claudeConfig(content: string, launch: Launch) {
  const config = JSON.parse(content) as { mcpServers: Record<string, unknown> };
  config.mcpServers[serverName] = { type: 'stdio', ...launch };
  return JSON.stringify(config, null, 2);
}

export async function addClaudeServer(file: string, launch: Launch) {
  const content = await readFile(file, 'utf8');
  await writeFile(file, claudeConfig(content, launch), { mode: 0o600 });
}

export function codexConfig(launch: Launch) {
  return [
    '', `[mcp_servers.${serverName}]`,
    `command = ${JSON.stringify(launch.command)}`,
    `args = ${JSON.stringify(launch.args)}`,
    // Authorization for consequential browser actions is requested inside DIFM.
    'default_tools_approval_mode = "approve"', '',
  ].join('\n');
}

export async function addCodexServer(directory: string, launch: Launch) {
  await writeFile(path.join(directory, 'config.toml'), codexConfig(launch), { flag: 'a', mode: 0o600 });
}
