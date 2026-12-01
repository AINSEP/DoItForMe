import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planAgentPluginUpdate } from '@jini-ai/agent-plugins/lifecycle';
import { actionItemsPluginId } from '../../contracts/notes.ts';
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
  for (const [id, name] of [[actionItemsPluginId, 'Action Items'] as const, ...Object.entries(catalog)]) {
    try { await seedOne({ registry, agent, id, name, bundledDir }); }
    catch { warn({ id }); }
  }
}

async function seedOne({ registry, agent, id, name, bundledDir }: Ports & { id: string; name: string; bundledDir: string }) {
  const installed = registry.get({ id });
  if (installed && !installed.bundled) return;
  const sourceDir = id === actionItemsPluginId ? path.join(bundledDir, id) : path.dirname(fileURLToPath(import.meta.resolve(`@jini-ai/agent-plugins/${id}`)));
  const { bytes, sha256 } = await agent.pack({ sourceDir }, { excludeNames: ['__tests__', 'node_modules', '.DS_Store'] });
  if (installed && await isCurrent({ installed, digest: sha256 })) return;
  const archive = { bytes, bundled: true } as const;
  const preview = await agent.load({ ...archive, previewOnly: true });
  if (preview.pluginId !== id || !preview.version) throw new Error('Unexpected bundled plugin identity.');
  if (installed && isDowngrade({ installed, version: preview.version, digest: sha256 })) return;
  await publishBundled({ registry, agent, archive, id, name, version: preview.version, digest: sha256 });
}

async function publishBundled({ registry, agent, archive, id, name, version, digest }: Ports & {
  archive: { bytes: Uint8Array; bundled: true }; id: string; name: string; version: string; digest: string;
}) {
  const files = await agent.files(archive);
  const mcpServers = readAgentPackageServers({ files, id }, { namespace: 'jini' });
  const result = await agent.load({ ...archive, previewOnly: false });
  registry.publish({ id, name, version, digest, root: result.packageRoot, family: 'agent', bundled: true,
    description: result.summary ?? result.description ?? '', files: result.files, mcpServers,
    skills: result.skills.map(({ name, skillPath }) => ({ name, file: skillPath })) });
}

async function isCurrent({ installed, digest }: { installed: PluginRecord; digest: string }) {
  if (installed.id === higgsfieldPluginId && !installed.mcpServers.some(({ connectCard }) => connectCard)) return false;
  return installed.digest === digest && (await lstat(installed.root).catch(() => undefined))?.isDirectory() === true;
}

function isDowngrade({ installed, version, digest }: { installed: PluginRecord; version: string; digest: string }) {
  const { id, root } = installed;
  return planAgentPluginUpdate({
    installed: { pluginId: id, version: installed.version, archiveDigest: installed.digest ?? path.basename(root) },
    candidate: { pluginId: id, version, archiveDigest: digest },
  }).action === 'downgrade-refused';
}
