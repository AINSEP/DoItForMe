import { maxMcpCatalogTools } from '@difm/contracts';
import path from 'node:path';
import type { McpServerConfig } from '@jini-ai/agent-plugins/lifecycle';
import { z } from 'zod';
import { mcpSourceInput } from '@difm/contracts';
import type { InstalledPackage } from '@difm/contracts';

const endpoint = z.url({ protocol: /^https$/ }).max(2048).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.search && !url.hash;
});
const descriptor = z.object({
  oauth: z.object({
    issuer: endpoint.optional(),
    authorizationEndpoint: endpoint,
    tokenEndpoint: endpoint,
    scopes: z.array(z.string().min(1).max(256).regex(/^\S+$/)).min(1).max(20),
    authorizationParameters: z.record(z.string(), z.string().max(256)).default({}),
    clientSecretLabel: z.string().min(1).max(120),
  }),
  connectCard: z.object({ title: z.string().min(1).max(80), description: z.string().min(1).max(400) }),
  externalRiskTools: z.array(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/)).max(maxMcpCatalogTools),
});
const extension = z.object({ extensions: z.object({ difm: z.object({
  displayName: z.string().min(1).max(80).optional(),
  managedStdio: z.record(z.string(), z.unknown()).optional(),
}) }) });

export type ManagedStdio = Pick<z.infer<typeof descriptor>, 'oauth' | 'externalRiskTools'>;
export type PluginServerRecord = InstalledPackage['mcpServers'][number] & { managedStdio?: ManagedStdio };

function scriptArgument(config: McpServerConfig) {
  if (config.type !== 'stdio' || config.command !== 'node' || config.args?.length !== 1 || config.cwd || Object.keys(config.env ?? {}).length) {
    throw new Error('A managed stdio declaration must run one bundled Node script.');
  }
  return config.args[0];
}

function bundledEntry({ config, files }: { config: McpServerConfig; files: ReadonlyMap<string, Buffer> }) {
  const entry = scriptArgument(config)?.replace(/^\.\//, '');
  if (!entry || !/^(?:[\w-]+\/)*[\w-]+\.mjs$/.test(entry) || !files.has(entry)) {
    throw new Error('A bundled stdio entry must be a package-relative .mjs file.');
  }
  return entry;
}

export function readBundledStdio({ name, id, config, manifest, files, directory }: {
  name: string; id: string; config: McpServerConfig; manifest: unknown; files: ReadonlyMap<string, Buffer>; directory?: string;
}): PluginServerRecord | undefined {
  if (!directory) return;
  const difm = extension.safeParse(manifest).data?.extensions.difm;
  const entries = difm?.managedStdio;
  if (!entries || !Object.hasOwn(entries, name)) return;
  const { oauth, connectCard, externalRiskTools } = descriptor.parse(entries[name]);
  const entry = bundledEntry({ config, files });
  return { name, config: mcpSourceInput.parse({ label: difm?.displayName ?? id, transport: 'stdio',
    command: process.execPath, args: [path.join(directory, entry)] }), connectCard, managedStdio: { oauth, externalRiskTools } };
}
