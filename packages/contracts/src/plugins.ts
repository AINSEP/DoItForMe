import { pluginId } from './plugin-id.js';
export { pluginId } from './plugin-id.js';
import { z } from 'zod';
import { pluginCatalogs, type PluginCatalogs } from './plugin-i18n.js';
import type { PluginContributions, PluginOAuth } from './plugin-contributions.js';
import type { SkillFinding, SkillCatalogEntry, skillCatalogQuery, skillEnable, skillKey } from './skill-import.js';
import type { McpSourceInput } from './external-mcp.js';
import type { PluginControlReply, PluginControlRequest } from './plugin-control.js';

export const pluginFamily = z.enum(['regular', 'agent']);

export const packageId = z.strictObject({ id: pluginId });
export const packageToggle = packageId.extend({ enabled: z.boolean() });
export const pluginNotes = packageId.extend({ content: z.string().max(16_000) });
export const packageFile = packageId.extend({ file: z.string().min(1).max(512) });
export const pluginImprovement = packageFile.extend({ content: z.string().min(1).max(16_000), expectedUpstream: z.string().max(256 * 1024).optional() });
export const packageServer = packageId.extend({ server: z.string().min(1).max(128) });
export const packageInstall = z.strictObject({ token: z.uuid() });
export const catalogInstall = z.strictObject({
  installRequestId: z.uuid(),
  id: pluginId, name: z.string().min(1), version: z.string().min(1), family: pluginFamily, digest: z.string().regex(/^[a-f0-9]{64}$/u),
});
export const pluginCatalogQuery = z.strictObject({ query: z.string().max(240).default(''), limit: z.number().int().min(1).max(30).optional() });
export const catalogPlugin = z.strictObject({
  id: pluginId, name: z.string(), description: z.string(), version: z.string(), family: pluginFamily,
  status: z.enum(['available', 'installed', 'enabled']), available: z.boolean(),
  skills: z.array(z.strictObject({ name: z.string(), description: z.string() })),
  toolKeywords: z.record(z.string(), z.string()), keywords: z.array(z.string()), questions: z.array(z.string()),
  score: z.number().optional(), i18n: pluginCatalogs.optional(),
  /** Set on an installed plugin when the copy that ships with the app has a different version ("Update available"). */
  latestVersion: z.string().min(1).optional(),
});
export type CatalogPlugin = z.infer<typeof catalogPlugin>;
export const pluginSetupItems = z.array(z.strictObject({ instruction: z.string(), label: z.string().optional() }));
export type PluginSetupItems = z.infer<typeof pluginSetupItems>;
export const pluginListQuery = z.strictObject({ status: catalogPlugin.shape.status.optional(), needsSetup: z.boolean().optional() });
export const pluginListEntry = z.strictObject({
  id: pluginId, name: z.string(), status: catalogPlugin.shape.status, family: pluginFamily, skills: z.array(z.string()), setup: pluginSetupItems,
});
export const maxPackageBytes = 32 * 1024 * 1024;

export type PluginFamily = z.infer<typeof pluginFamily>;
export type InstalledPackage = {
  id: string;
  name: string;
  version: string;
  description: string;
  family: PluginFamily;
  enabled: boolean;
  setup?: PluginSetupItems;
  bundled?: true;
  files: readonly string[];
  skills: readonly { name: string; file: string }[];
  taskTypeIds?: readonly string[];
  contributions?: PluginContributions;
  i18n?: PluginCatalogs;
  mcpServers: readonly { name: string; config: McpSourceInput | null; bearer?: boolean; tokenAuth?: { helpUrl: string; probeUrl: string }; localEntry?: string; oauth?: PluginOAuth;
    connectCard?: { title: string; description: string }; writeTools?: readonly string[] }[];
};
/** One package file as the review modal shows it: text, or null with the reason it is not shown (binary or too large). */
export type PackageReviewFile = { relativePath: string; content: string | null; unavailableReason?: string };
export type PackagePreview = Pick<InstalledPackage, 'id' | 'name' | 'version' | 'family' | 'i18n'> & {
  token: string; update?: boolean; findings?: readonly SkillFinding[];
  /** The package's files for the person's review; the agent gets names only (plugin.prepareInstall). */
  files?: readonly PackageReviewFile[];
};
export type PackageUpload = { family: PluginFamily; bytes: Uint8Array };

export type PluginOverlay = { file: string; base: string; content: string; upstream: string | null; conflict: boolean };
export type PluginLayers = {
  overrides: PluginOverlay[]; notes: string;
  data: { typeId: string; label: string; installed: boolean; count: number }[];
};

export const PLUGIN_CHANNELS = {
  list: 'difm:plugins:list', search: 'difm:plugins:search', changed: 'difm:plugins:changed',
  preview: 'difm:plugins:preview', bundled: 'difm:plugins:preview-bundled',
  install: 'difm:plugins:install',
  toggle: 'difm:plugins:toggle',
  file: 'difm:plugins:file',
  connect: 'difm:plugins:connect',
  layers: 'difm:plugins:layers',
  saveNotes: 'difm:plugins:save-notes', improvement: 'difm:plugins:save-improvement',
  removeImprovement: 'difm:plugins:remove-improvement', remove: 'difm:plugins:remove',
  purge: 'difm:plugins:purge',
  controlSettings: 'difm:plugins:control-settings',
} as const;

export interface PluginBridge {
  skillCatalog?: (input: z.infer<typeof skillCatalogQuery>) => Promise<SkillCatalogEntry[]>;
  importSkill?: (input: z.infer<typeof skillKey>) => Promise<{ id: string; enabled: boolean }>;
  enableSkill?: (input: z.infer<typeof skillEnable>) => Promise<{ id: string; enabled: boolean }>;
  searchCatalog?: (input: z.infer<typeof pluginCatalogQuery>) => Promise<CatalogPlugin[]>;
  list: () => Promise<InstalledPackage[]>;
  onChanged?: (input: { listener: () => void }) => () => void;
  previewBundled: (input: z.infer<typeof packageId>) => Promise<PackagePreview>;
  layers: (input: z.infer<typeof packageId>) => Promise<PluginLayers>;
  saveNotes: (input: z.infer<typeof pluginNotes>) => Promise<void>;
  saveImprovement: (input: z.infer<typeof pluginImprovement>) => Promise<void>;
  removeImprovement: (input: z.infer<typeof packageFile>) => Promise<void>;
  remove: (input: z.infer<typeof packageId>) => Promise<void>;
  purge: (input: z.infer<typeof packageId>) => Promise<void>;
  preview: (input: PackageUpload) => Promise<PackagePreview>;
  install: (input: { token: string }) => Promise<void>;
  toggle: (input: { id: string; enabled: boolean }) => Promise<void>;
  connect: (input: { id: string; server: string }) => Promise<void>;
  file: (input: { id: string; file: string }) => Promise<string>;
  controlSettings: <R extends PluginControlRequest>(input: R) => Promise<PluginControlReply<R>>;
}
