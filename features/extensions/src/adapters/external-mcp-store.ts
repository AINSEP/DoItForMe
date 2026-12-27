import { McpSourceUnreadableError } from '../core/mcp-failure.ts';
import type { TrashService } from './ports.ts';
import type { RemoteToolDescriptor } from '@jini-ai/mcp/federation';
import type { DatabaseSync } from 'node:sqlite';
import { mcpSourceInput, type McpCredentialInput, type McpGrantInput, type McpSourceInput } from '@difm/contracts';
import type { ManagedStdio } from './plugins/bundled-stdio.ts';

type Grant = NonNullable<McpGrantInput['grant']>;
type StoredGrant = { mode: Grant; fingerprint: string };
export type McpSource = { id: string; config: McpSourceInput; pluginId?: string; managedStdio?: ManagedStdio };

type SourceRow = { id: string; config: string };
type GrantRow = { tool: string; mode: Grant; fingerprint: string };

function decodeSource({ id, config }: SourceRow): McpSource {
  try {
    const { pluginId, managedStdio, ...input } = JSON.parse(config) as McpSourceInput & Pick<McpSource, 'pluginId' | 'managedStdio'>;
    return { id, config: mcpSourceInput.parse(input), pluginId, managedStdio };
  } catch (error) {
    throw new McpSourceUnreadableError(id, error);
  }
}

function initializeMcpTables(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mcp_servers (
      id TEXT PRIMARY KEY, config TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS mcp_tool_catalogs (
      server_id TEXT PRIMARY KEY REFERENCES mcp_servers(id) ON DELETE CASCADE,
      tools_json TEXT NOT NULL, verified_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS mcp_grants (
      server_id TEXT NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
      tool TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('read', 'write')), fingerprint TEXT NOT NULL,
      PRIMARY KEY (server_id, tool)
    ) STRICT;
  `);
}

/** Owner-added servers go to Trash. Deleting the last one saved for an address also ends its sign-in. */
function bindPurgedAddresses({ db, trash }: { db: DatabaseSync; trash?: TrashService }) {
  const address = db.prepare("SELECT json_extract(config, '$.url') AS url FROM mcp_servers WHERE id = ?");
  const saved = db.prepare("SELECT 1 FROM mcp_servers WHERE json_extract(config, '$.pluginId') IS NULL AND json_extract(config, '$.url') = ?");
  const purged = new Set<string>();
  let release: ((url: string) => void) | undefined;
  trash?.registerTable('integration', db, 'mcp_servers', {
    title: "json_extract(config, '$.label')", kind: "'Integration'", where: "json_extract(config, '$.pluginId') IS NULL", ownerOnlyRestore: true,
    beforePurge: (id) => { const url = address.get(id)?.['url']; if (typeof url === 'string') purged.add(url); },
    // Runs after the delete commits: the sign-in vault opens its own transaction.
    changed: () => {
      for (const url of purged) if (!saved.get(url)) release?.(url);
      purged.clear();
    },
  });
  return (listener: (url: string) => void) => { release = listener; };
}

export function createExternalMcpStore({ db, trash }: { db: DatabaseSync; trash?: TrashService }) {
  initializeMcpTables(db);
  const addressSignIn = bindPurgedAddresses({ db, trash });
  const live = trash ? trash.live('integration', 'mcp_servers.id') : '1';
  const rows = db.prepare(`SELECT id, config FROM mcp_servers WHERE ${live} ORDER BY rowid`);
  const insert = db.prepare('INSERT INTO mcp_servers (id, config) VALUES (?, ?)');
  const update = db.prepare('UPDATE mcp_servers SET config = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM mcp_servers WHERE id = ?');
  const grants = db.prepare('SELECT tool, mode, fingerprint FROM mcp_grants WHERE server_id = ?');
  const setGrant = db.prepare(`
    INSERT INTO mcp_grants (server_id, tool, mode, fingerprint) VALUES (?, ?, ?, ?)
    ON CONFLICT (server_id, tool) DO UPDATE SET mode = excluded.mode, fingerprint = excluded.fingerprint
  `);
  const catalog = db.prepare('SELECT tools_json AS tools, verified_at AS verifiedAt FROM mcp_tool_catalogs WHERE server_id = ?');
  const saveCatalog = db.prepare(`
    INSERT INTO mcp_tool_catalogs (server_id, tools_json, verified_at) VALUES (?, ?, ?)
    ON CONFLICT (server_id) DO UPDATE SET tools_json = excluded.tools_json, verified_at = excluded.verified_at
  `);
  const revoke = db.prepare('DELETE FROM mcp_grants WHERE server_id = ? AND tool = ?');
  return {
    onAddressPurged: addressSignIn,
    list: () => (rows.all() as SourceRow[]).map(decodeSource),
    add: ({ id, config, pluginId, managedStdio }: McpSource) => { insert.run(id, JSON.stringify({ ...config, pluginId, managedStdio })); },
    /** Replaces the saved declaration. The connection keeps its id, grants, catalog and sign-in. */
    update: ({ id, config, pluginId, managedStdio }: McpSource) => { update.run(JSON.stringify({ ...config, pluginId, managedStdio }), id); },
    remove: ({ id }: { id: string }) => { remove.run(id); },
    catalog: ({ id }: { id: string }) => {
      const row = catalog.get(id) as { tools: string; verifiedAt: string } | undefined;
      return row && { tools: JSON.parse(row.tools) as RemoteToolDescriptor[], verifiedAt: row.verifiedAt };
    },
    saveCatalog: ({ id, tools, verifiedAt }: { id: string; tools: readonly RemoteToolDescriptor[]; verifiedAt: string }) => {
      saveCatalog.run(id, JSON.stringify(tools), verifiedAt);
    },
    grants: ({ id }: { id: string }) => new Map<string, StoredGrant>(
      (grants.all(id) as GrantRow[]).map(({ tool, mode, fingerprint }) => [tool, { mode, fingerprint }])),
    setGrant: ({ id, tool, grant, fingerprint }: McpGrantInput & { fingerprint: string }) => {
      if (grant) setGrant.run(id, tool, grant, fingerprint);
      else revoke.run(id, tool);
    },
  };
}

export type ExternalMcpStore = ReturnType<typeof createExternalMcpStore>;

export function bindMcpCredentials({ db }: { db: DatabaseSync }) {
  db.exec(`CREATE TABLE IF NOT EXISTS mcp_secret_refs (
    server_id TEXT PRIMARY KEY REFERENCES mcp_servers(id) ON DELETE CASCADE,
    secret_id TEXT NOT NULL REFERENCES secrets_vault(id) ON DELETE CASCADE,
    env_name TEXT
  ) STRICT;
  CREATE INDEX IF NOT EXISTS mcp_secret_refs_secret ON mcp_secret_refs(secret_id);`);
  const select = db.prepare('SELECT secret_id AS id, env_name AS envName FROM mcp_secret_refs WHERE server_id = ?');
  const remove = db.prepare('DELETE FROM mcp_secret_refs WHERE server_id = ?');
  const insert = db.prepare(`
    INSERT INTO mcp_secret_refs (server_id, secret_id, env_name) VALUES (?, ?, ?)
    ON CONFLICT(server_id) DO UPDATE SET secret_id = excluded.secret_id, env_name = excluded.env_name
  `);
  const users = db.prepare(`
    SELECT source.id, json_extract(source.config, '$.label') AS label
    FROM mcp_secret_refs AS ref JOIN mcp_servers AS source ON source.id = ref.server_id
    WHERE ref.secret_id = ? ORDER BY source.id
  `);
  return {
    get: ({ id }: { id: string }) => {
      const row = select.get(id) as { id: string; envName: string | null } | undefined;
      return row && { id: row.id, ...(row.envName === null ? {} : { envName: row.envName }) };
    },
    set: ({ id, credentialId, envName }: McpCredentialInput) => {
      if (credentialId === null) remove.run(id);
      else insert.run(id, credentialId, envName ?? null);
    },
    users: ({ id }: { id: string }) => users.all(id) as { id: string; label: string }[],
  };
}

export type McpCredentials = ReturnType<typeof bindMcpCredentials>;
