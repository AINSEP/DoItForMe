import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planAgentPluginUpdate } from '@jini-ai/agent-plugins/lifecycle';
import { applyToJobsPluginId, pluginId } from '../../contracts/plugins.ts';
import { readAgentPackageServers, type bindAgentPackages } from './agent-packages.ts';
import { higgsfieldPluginId } from './higgsfield-package.ts';
import type { PluginRecord, PluginRegistry } from './registry.ts';

const catalog = {
  calendly: 'Calendly',
  'charts-echarts': 'ECharts Charts',
  'charts-recharts': 'Recharts Charts',
  composio: 'Composio',
  'ffmpeg-transcode': 'FFmpeg Transcode',
  github: 'GitHub',
  'google-workspace': 'Google Workspace',
  'higgsfield-media': 'Higgsfield',
  jev: 'Jev',
  kuinetic: 'kUInetic',
  meilisearch: 'Meilisearch',
  opentelemetry: 'OpenTelemetry',
  posthog: 'PostHog',
  resend: 'Resend',
  sentry: 'Sentry',
  'shadcn-ui': 'shadcn/ui',
  'slide-design': 'Slide Design',
  'software-engineering': 'Software Engineering',
  supabase: 'Supabase',
  'ui-ux-design': 'UI/UX Design',
};

type Ports = { registry: PluginRegistry; agent: ReturnType<typeof bindAgentPackages> };

export async function seedBundledAgentCatalog({ registry, agent, warn, bundledDir }: Ports & {
  bundledDir: string;
  warn: (input: { id: string }) => void;
}) {
  const entries = await readdir(bundledDir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const id = entry.name;
    if (!entry.isDirectory() || id === applyToJobsPluginId || !pluginId.safeParse(id).success) continue;
    const sourceDir = path.join(bundledDir, id);
    if (!(await lstat(path.join(sourceDir, 'plugin.json')).catch(() => undefined))?.isFile()) continue;
    try { await seedOne({ registry, agent, id, sourceDir, localDirectory: sourceDir }); }
    catch { warn({ id }); }
  }
  for (const [id, name] of Object.entries(catalog)) {
    try {
      const sourceDir = path.dirname(fileURLToPath(import.meta.resolve(`@jini-ai/agent-plugins/${id}`)));
      await seedOne({ registry, agent, id, name, sourceDir });
    }
    catch { warn({ id }); }
  }
}

async function seedOne({ registry, agent, id, name, sourceDir, localDirectory }: Ports & { id: string; name?: string; sourceDir: string; localDirectory?: string }) {
  const installed = registry.get({ id });
  if (installed && !installed.bundled) return;
  const { bytes, sha256 } = await agent.pack({ sourceDir }, { excludeNames: ['__tests__', 'node_modules', '.DS_Store'] });
  if (installed && await isCurrent({ installed, digest: sha256, sourceDir })) return;
  const archive = { bytes, bundled: true } as const;
  const identity = bundledIdentity({ id, name, preview: await agent.load({ ...archive, previewOnly: true }) });
  if (installed && isDowngrade({ installed, version: identity.version, digest: sha256 })) return;
  await publishBundled({ registry, agent, archive, id, ...identity, digest: sha256, localDirectory });
}

function bundledIdentity({ id, name, preview }: { id: string; name?: string; preview: { pluginId: string; version?: string; displayName?: string } }) {
  if (preview.pluginId !== id || !preview.version) throw new Error('Unexpected bundled plugin identity.');
  return { name: name ?? preview.displayName ?? id, version: preview.version };
}

async function publishBundled({ registry, agent, archive, id, name, version, digest, localDirectory }: Ports & {
  archive: { bytes: Uint8Array; bundled: true }; id: string; name: string; version: string; digest: string; localDirectory?: string;
}) {
  const files = await agent.files(archive);
  const mcpServers = readAgentPackageServers({ files, id }, { namespace: localDirectory ? 'difm' : 'jini', localDirectory });
  const result = await agent.load({ ...archive, previewOnly: false });
  registry.publish({ id, name, version, digest, root: result.packageRoot, family: 'agent', bundled: true,
    description: result.summary ?? result.description ?? '', files: result.files, mcpServers,
    skills: result.skills.map(({ name, skillPath }) => ({ name, file: skillPath })) });
}

async function isCurrent({ installed, digest, sourceDir }: { installed: PluginRecord; digest: string; sourceDir: string }) {
  if (installed.id === higgsfieldPluginId && !installed.mcpServers.some(({ connectCard }) => connectCard)) return false;
  if (installed.mcpServers.some(({ config, managedStdio }) => managedStdio && !currentLaunch({ config, sourceDir }))) return false;
  return installed.digest === digest && (await lstat(installed.root).catch(() => undefined))?.isDirectory() === true;
}

function currentLaunch({ config, sourceDir }: { config: PluginRecord['mcpServers'][number]['config']; sourceDir: string }) {
  const entry = config?.transport === 'stdio' && config.command === process.execPath && config.args[0];
  return typeof entry === 'string' && entry.startsWith(`${sourceDir}${path.sep}`);
}

function isDowngrade({ installed, version, digest }: { installed: PluginRecord; version: string; digest: string }) {
  const { id, root } = installed;
  return planAgentPluginUpdate({
    installed: { pluginId: id, version: installed.version, archiveDigest: installed.digest ?? path.basename(root) },
    candidate: { pluginId: id, version, archiveDigest: digest },
  }).action === 'downgrade-refused';
}
