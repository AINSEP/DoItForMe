import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { SqliteTraceDiagnostic } from '@jini-ai/provider-plugins/observability-sqlite-trace/server';
import { loadPackagedProviderPlugins } from '@jini-ai/plugins/host/node';
import type { PluginManifest } from '@jini-ai/plugins/host';
import { openSqliteTrace } from '@jini-ai/provider-plugins/observability-sqlite-trace/load';

export function verifyTraceEntry(manifest: PluginManifest, bytes: Uint8Array) {
  const digest = 'sha256-' + createHash('sha256').update(bytes).digest('hex');
  if (manifest.integrity?.['server/index.mjs'] !== digest) throw new Error('SQLite trace plugin integrity mismatch.');
}

async function verifiedManifestPath() {
  const manifestUrl = import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace');
  const manifest: PluginManifest = JSON.parse(await readFile(new URL(manifestUrl), 'utf8'));
  const entry = new URL('server/index.mjs', manifestUrl);
  // Keep the literal package edge visible to the boundary scanner and verify that exact module.
  if (entry.href !== import.meta.resolve('@jini-ai/provider-plugins/observability-sqlite-trace/server')) {
    throw new Error('SQLite trace plugin entry mismatch.');
  }
  verifyTraceEntry(manifest, await readFile(entry));
  return fileURLToPath(manifestUrl);
}

export type TraceOptions = { path: string; scenario: string; commit: string; exactSecrets: readonly string[]; onFailure: (input: SqliteTraceDiagnostic) => void };

// Before Jini 0.7.36, DIFM supplied its own opener for this reason.

/* The default opener sets WAL before checking the schema. Refused trace files must stay byte-for-byte intact. */

export async function openSqliteProvider({ path, scenario, commit, exactSecrets, onFailure }: TraceOptions) {
  // The provider-only capture has no route or tool handlers that need SDK capabilities.
  const { aiTrace, observability, close } = await openSqliteTrace({
    settings: { path, app: 'DoItForMe', scenario, commit },
    // Jini now checks the schema before any journal-mode change.
    loadProviders: loadPackagedProviderPlugins,
  }, { manifestPath: await verifiedManifestPath(), exactSecrets, onFailure: (_error, event) => onFailure(event) });
  return { sink: aiTrace, port: observability, close };
}
