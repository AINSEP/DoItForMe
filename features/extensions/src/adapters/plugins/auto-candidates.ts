import { type ExtensionReporter } from '../../core/tool-failure.ts';
import path from 'node:path';
import type { AgentPluginSearchCandidate, ResolveAgentPluginRefsResult } from '@jini-ai/agent-plugins/lifecycle';
import { catalogSkills, manifest } from './search-metadata.ts';
import type { PluginPackages } from './packages.ts';
import type { PluginRecord } from './registry.ts';

type Packages = Pick<PluginPackages, 'find' | 'effectiveFile'> & { listRecords: () => readonly PluginRecord[] };
type Request = { pluginId: string; skill?: string; file?: string };

const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 60) : [];
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;

function extension(raw: Record<string, unknown>): Record<string, unknown> {
  const extensions = raw['extensions'];
  if (!extensions || typeof extensions !== 'object') return {};
  const record = extensions as Record<string, unknown>;
  const found = record['difm'] ?? record['jini'];
  return found && typeof found === 'object' ? found as Record<string, unknown> : {};
}

/** One installed agent plugin as Jini's ranker sees it. Reads only plugin.json and SKILL.md headers. */
export function agentPluginCandidate(record: PluginRecord): AgentPluginSearchCandidate | undefined {
  if (record.family !== 'agent' || record.importedSkill) return;
  const raw = manifest(record.root);
  const ext = extension(raw);
  return {
    pluginId: record.id, version: record.version, displayName: text(ext['displayName']) ?? record.name,
    summary: text(ext['summary']), description: record.description, keywords: strings(raw['keywords']),
    provides: strings(ext['provides']), requires: strings(ext['requires']), companions: strings(ext['companions']),
    enabled: record.enabled, mcpServerIds: record.mcpServers.map(({ name }) => name),
    skills: catalogSkills(record.root, record.skills).map(({ name, description }) => ({ name, summary: description })),
  };
}

export function bindAgentPluginCandidates({ packages }: { packages: Pick<Packages, 'listRecords'> }) {
  type Metadata = { revision: string; candidate: AgentPluginSearchCandidate };
  let previous = new Map<string, Metadata>();
  return () => {
    const current = new Map<string, Metadata>();
    const candidates = packages.listRecords().flatMap((record) => {
      const revision = JSON.stringify([record.root, record.digest, record.name, record.version, record.skills]);
      const cached = previous.get(record.id);
      const candidate = cached?.revision === revision ? cached.candidate : agentPluginCandidate(record);
      if (!candidate) return [];
      current.set(record.id, { revision, candidate });
      return [{ ...candidate, enabled: record.enabled }];
    });
    previous = current;
    return candidates;
  };
}

/** The plugin's entry skill: the one named like the plugin, else its first skill. */
function entrySkill(record: PluginRecord, requested?: string) {
  if (requested) return record.skills.find(({ name }) => name === requested);
  return record.skills.find(({ name }) => name === record.id) ?? record.skills[0];
}

function skillFile(skill: { file: string }, file?: string) {
  if (!file || file === 'SKILL.md') return skill.file;
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(skill.file), file));
  if (joined.startsWith('..') || path.posix.isAbsolute(joined) || !/\.(?:md|txt|json)$/iu.test(joined)) return;
  return joined;
}

function inventory(record: PluginRecord, skill: { file: string }) {
  const folder = path.posix.dirname(skill.file) + '/';
  const others = (record.files ?? []).filter((file) => file.startsWith(folder) && file !== skill.file).map((file) => file.slice(folder.length));
  return others.length ? `\nSkill files you can load: ${others.slice(0, 30).join(', ')}` : '';
}

const framing = "The SKILL.md above is this Agent Plugin's own instructions. Follow them, including any files it tells you to load before starting work.";

/**
 * DIFM's resolver port for Jini's automatic-use controller. Jini's own resolver reads its activations.json
 * and only the eponymous skill; DIFM keeps enablement in its registry and many plugins name skills by task.
 */
type Located = { ok: true; record: PluginRecord; chosen: PluginRecord['skills'][number]; target: string } | { ok: false; reason: string };

function locate(packages: Packages, { pluginId, skill, file }: Request, allowInactive: boolean): Located {
  const record = packages.find({ id: pluginId });
  if (!record || record.family !== 'agent') return { ok: false, reason: `Agent Plugin '${pluginId}' is not installed.` };
  if (!record.enabled && !allowInactive) return { ok: false, reason: `Agent Plugin '${pluginId}' is off.` };
  const chosen = entrySkill(record, skill);
  const target = chosen && skillFile(chosen, file);
  if (!chosen || !target) return { ok: false, reason: `Agent Plugin '${pluginId}' has no readable skill by that name.` };
  return { ok: true, record, chosen, target };
}

/**
 * DIFM's resolver port for Jini's automatic-use controller. Jini's own resolver reads its activations.json
 * and only the eponymous skill; DIFM keeps enablement in its registry and many plugins name skills by task.
 */
export function bindAgentPluginResolver({ packages, report }: { packages: Packages; report?: ExtensionReporter }) {
  return async (request: Request, { allowInactiveGuidance = false }: { allowInactiveGuidance?: boolean } = {}): Promise<ResolveAgentPluginRefsResult> => {
    const found = locate(packages, request, allowInactiveGuidance);
    if (!found.ok) return found;
    const { record, chosen, target } = found;
    const { pluginId } = request;
    const content = await packages.effectiveFile({ id: pluginId, file: target }).catch((error: unknown) => { report?.({ operation: 'extensions.guidance.file', error }); return undefined; });
    if (content === undefined) return { ok: false, reason: `Agent Plugin '${pluginId}' has no readable '${target}'.` };
    const note = record.enabled ? '' : `Agent Plugin '${pluginId}' is installed, off. Read-only guidance follows; its tools are unavailable until enabled.\n\n`;
    const guidance = record.contributions?.desktopGuidance;
    const body = target === chosen.file ? [guidance, `${content.trim()}${inventory(record, chosen)}`, framing].filter(Boolean).join('\n\n') : content.trim();
    return { ok: true, promptPrefix: `${note}<<AGENT_PLUGIN pluginId="${pluginId}">>\n${body}\n<</AGENT_PLUGIN>>` };
  };
}

export function formatPluginToolPointer({ pluginId, skill, file }: { pluginId: string; skill?: string; file?: string }) {
  const input = JSON.stringify({ pluginId, ...(skill ? { skill } : {}), ...(file ? { file } : {}) });
  return `invoke plugin.load with ${input}`;
}
