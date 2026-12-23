import path from 'node:path';
import { selectedSkillGroup } from './groups.ts';
import { inspectSkillFolder } from './inspection.ts';
import type { SkillCatalogEntry } from '@difm/contracts';
import type { PluginPackages } from '../plugins/packages.ts';
import { checkSkill } from './compatibility.ts';
import { importedId, withSkillPackage } from './package.ts';
import { readSourceSkill, skillSourceCatalog, type ImportedSourceSkill } from './source.ts';

type Key = { source: string; skill: string };
type Query = { source: string; query?: string };

export function selectedSkillName(prompt: string) {
  return /^\/skill[ \t]+([a-z0-9][a-z0-9-]{0,79})(?=\s|$)/u.exec(prompt)?.[1];
}

function grantsCover(capabilities: ImportedSourceSkill['capabilities'], grants: ImportedSourceSkill['capabilities'] = []) {
  return capabilities.every((capability) => grants.includes(capability));
}

function installationStatus(packages: PluginPackages, source: string, selected: ImportedSourceSkill) {
  const { skill, row, capabilities } = selected;
  const existing = packages.find({ id: importedId({ source, skill: skill.name }) });
  const own = existing?.importedSkill?.source === source ? existing : undefined;
  const bundleEnabled = row.bundled ? packages.enabled({ id: row.bundled }) : false;
  const enabled = own ? own.enabled : bundleEnabled;
  const granted = grantsCover(capabilities, own?.importedSkill?.grants);
  return { enabled, granted, own, installed: Boolean(own) || bundleEnabled };
}

function catalogItem(packages: PluginPackages, source: string, selected: ImportedSourceSkill, deadline?: number): SkillCatalogEntry {
  const { skill, row, capabilities } = selected;
  const { enabled, granted, installed, own } = installationStatus(packages, source, selected);
  const status = checkSkill({ skill, unsupported: row.unsupported, capabilities, granted: enabled && granted });
  const findings = own
    ? installedSkillFindings(packages, { source, skill: skill.name }, selected.findings, deadline)
    : selected.findings;
  return { findings, skill: skill.name, name: skill.name, description: skill.description, version: skill.version, author: skill.author, license: skill.license,
    category: skill.category, tags: skill.tags, ...status, capabilities, installed, enabled, bundled: Boolean(row.bundled) };
}

function describeSourceSkill(packages: PluginPackages, input: Parameters<typeof readSourceSkill>[0]): SkillCatalogEntry {
  try { return catalogItem(packages, input.source, readSourceSkill(input), input.deadline); }
  catch (error) {
    packages.report?.({ operation: 'extensions.skill.catalog', error });
    const { skill, category, bundled } = input.row;
    return { skill, name: skill, category, bundled: Boolean(bundled), description: '', version: '', author: '', license: '', tags: [],
      status: 'unsupported', reasons: ['The source skill is missing or its YAML frontmatter is invalid.'], capabilities: [], installed: false, enabled: false };
  }
}

export function installedSkillFindings(packages: PluginPackages, key: Key, sourceFindings: SkillCatalogEntry['findings'] = [], deadline?: number) {
  const record = packages.get({ id: importedId(key) });
  const current = inspectSkillFolder(path.join(record.root, 'skills', key.skill), deadline, record.root);
  return [...new Set([...sourceFindings, ...(record.importedSkill?.findings ?? []), ...current])].sort();
}

export function bindSkillImports(packages: PluginPackages) {
  const { bundledDir } = packages;
  const sourceFor = (source: string) => skillSourceCatalog({ source, bundledDir });
  const load = (input: Key) => {
    const { source, skill } = input;
    const catalog = sourceFor(source);
    const row = catalog.entries.find((entry) => entry.skill === skill);
    if (!row) throw new Error('This source has no skill by that name.');
    return { title: catalog.name, selected: readSourceSkill({ bundledDir, source, root: catalog.root, row }) };
  };
  return {
    load,
    catalog: ({ source, query }: Query) => {
      const { root, entries } = sourceFor(source);
      const search = query?.toLowerCase().trim().split(/\s+/u) ?? [];
      const deadline = performance.now() + 150;
      return entries.map((row) => describeSourceSkill(packages, { bundledDir, source, root, row, deadline }))
        .filter((item) => search.every((word) => [item.name, item.description, item.category, ...item.tags].join(' ').toLowerCase().includes(word)));
    },
    install: async (input: Key) => {
      const { source } = input;
      const { title, selected } = load(input);
      const { skill, row, capabilities } = selected;
      const result = checkSkill({ skill, unsupported: row.unsupported, capabilities });
      if (result.status !== 'works' && result.status !== 'needs capability') throw new Error(result.reasons.join(' '));
      const installed = await withSkillPackage({ source, title, selected, work: (sourceDir) => packages.installImported({ sourceDir,
        imported: { source, name: skill.name, platforms: skill.platforms, prerequisites: skill.prerequisites, capabilities, grants: [], findings: selected.findings } }) });
      return { ...installed, findings: installedSkillFindings(packages, input, selected.findings) };
    },
  };
}

export function enabledImportedSkill(packages: PluginPackages, name: string) {
  return packages.list().flatMap(({ id, enabled }) => {
    if (!enabled) return [];
    const record = packages.get({ id });
    const { importedSkill } = record;
    return importedSkill?.name === name && importedSkill.capabilities.every((capability) => importedSkill.grants.includes(capability)) ? [record] : [];
  })[0];
}

function enabledBundledSkill(packages: PluginPackages, name: string) {
  return packages.listBundled().find((record) => record.enabled && record.skills.some((skill) => skill.name === name));
}

function accessIssue(record: ReturnType<typeof enabledImportedSkill>, scopedTools: boolean) {
  const imported = record?.importedSkill;
  if (!imported) return '';
  if (imported.capabilities.length && !scopedTools) return 'Select Claude Code or Codex to use this skill’s Do It For Me commands.';
  const status = checkSkill({ skill: { ...imported, body: '' }, capabilities: imported.capabilities, granted: true });
  return status.reasons.join(' ');
}

export async function selectedSkillInstructions(packages: PluginPackages, prompt: string, scopedTools: boolean) {
  const group = selectedSkillGroup(prompt);
  if (group && !selectedSkillName(prompt)) return packages.skillGroups.instructions(group);
  return selectedIndividualSkill(packages, prompt, scopedTools);
}

async function selectedIndividualSkill(packages: PluginPackages, prompt: string, scopedTools: boolean) {
  const name = selectedSkillName(prompt);
  if (!name) return '';
  const own = enabledImportedSkill(packages, name);
  const record = own ?? enabledBundledSkill(packages, name);
  const file = record?.skills.find((skill) => skill.name === name)?.file;
  if (!record || !file) return `The requested skill ${name} is unavailable. Ask the user to install and enable it on the Skills page.`;
  const issue = accessIssue(own, scopedTools);
  if (issue) return `The requested skill ${name} is unavailable. ${issue}`;
  const content = await packages.effectiveFile({ id: record.id, file });
  return `The user selected the installed ${name} skill. Apply it to the user's request subject to the current chat permissions and available tools.\n\n<skill>\n${content}\n</skill>`;
}
