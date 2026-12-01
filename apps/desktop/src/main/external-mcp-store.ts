import type { DatabaseSync } from 'node:sqlite';
import { mcpSourceInput, type McpGrantInput, type McpSourceInput } from '../contracts/external-mcp.ts';

type Grant = NonNullable<McpGrantInput['grant']>;
type StoredGrant = { mode: Grant; fingerprint: string };
export type McpSource = { id: string; config: McpSourceInput; pluginId?: string };

type SourceRow = { id: string; config: string };
type GrantRow = { tool: string; mode: Grant; fingerprint: string };

function decodeSource({ id, config }: SourceRow): McpSource {
  const { pluginId, ...input } = JSON.parse(config) as McpSourceInput & { pluginId?: string };
  return { id, config: mcpSourceInput.parse(input), pluginId };
}

export function createExternalMcpStore({ db }: { db: DatabaseSync }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mcp_servers (
      id TEXT PRIMARY KEY, config TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS mcp_grants (
      server_id TEXT NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
      tool TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('read', 'write')), fingerprint TEXT NOT NULL,
      PRIMARY KEY (server_id, tool)
    ) STRICT;
  `);
  const rows = db.prepare('SELECT id, config FROM mcp_servers ORDER BY rowid');
  const insert = db.prepare('INSERT INTO mcp_servers (id, config) VALUES (?, ?)');
  const remove = db.prepare('DELETE FROM mcp_servers WHERE id = ?');
  const grants = db.prepare('SELECT tool, mode, fingerprint FROM mcp_grants WHERE server_id = ?');
  const setGrant = db.prepare(`
    INSERT INTO mcp_grants (server_id, tool, mode, fingerprint) VALUES (?, ?, ?, ?)
    ON CONFLICT (server_id, tool) DO UPDATE SET mode = excluded.mode, fingerprint = excluded.fingerprint
  `);
  const revoke = db.prepare('DELETE FROM mcp_grants WHERE server_id = ? AND tool = ?');
  return {
    list: () => (rows.all() as SourceRow[]).map(decodeSource),
    add: ({ id, config, pluginId }: McpSource) => { insert.run(id, JSON.stringify({ ...config, pluginId })); },
    remove: ({ id }: { id: string }) => { remove.run(id); },
    grants: ({ id }: { id: string }) => new Map<string, StoredGrant>(
      (grants.all(id) as GrantRow[]).map(({ tool, mode, fingerprint }) => [tool, { mode, fingerprint }])),
    setGrant: ({ id, tool, grant, fingerprint }: McpGrantInput & { fingerprint: string }) => {
      if (grant) setGrant.run(id, tool, grant, fingerprint);
      else revoke.run(id, tool);
    },
  };
}

export type ExternalMcpStore = ReturnType<typeof createExternalMcpStore>;
