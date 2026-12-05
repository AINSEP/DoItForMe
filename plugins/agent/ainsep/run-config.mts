import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { serverName, type Launch } from './companion.mjs';

type HttpEndpoint = { url: string; token: string };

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

export async function stageAgyWorkspace({ cwd, launch, bridge }: {
  cwd: string; launch?: Launch; bridge: HttpEndpoint;
}) {
  // Only the DIFM-owned chat directory is used. agy's personal mcp_config.json is never changed.
  const directory = await mkdtemp(path.join(cwd, 'agy-browser-'));
  const cleanup = () => rm(directory, { recursive: true, force: true });
  try {
    const agents = path.join(directory, '.agents');
    await mkdir(agents, { mode: 0o700 });
    const mcpServers = {
      jini: { serverUrl: bridge.url, headers: { Authorization: `Bearer ${bridge.token}` } },
      ...(launch && { [serverName]: launch }),
    };
    await writeFile(path.join(agents, 'mcp_config.json'), JSON.stringify({ mcpServers }), { flag: 'wx', mode: 0o600 });
    return { directory, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
