import { z } from 'zod';
import type { PluginContributions, PluginOAuth } from './plugin-contributions.ts';
import type { McpSourceInput } from './external-mcp.ts';
import type { PluginControlReply, PluginControlRequest } from './plugin-control.ts';

export const pluginFamily = z.enum(['regular', 'agent']);
export const pluginId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
export const packageId = z.strictObject({ id: pluginId });
export const packageToggle = packageId.extend({ enabled: z.boolean() });
export const pluginNotes = packageId.extend({ content: z.string().max(16_000) });
export const packageFile = packageId.extend({ file: z.string().min(1).max(512) });
export const pluginImprovement = packageFile.extend({ content: z.string().min(1).max(16_000), expectedUpstream: z.string().max(256 * 1024).optional() });
export const packageServer = packageId.extend({ server: z.string().min(1).max(128) });
export const packageInstall = z.strictObject({ token: z.uuid() });
export const maxPackageBytes = 32 * 1024 * 1024;

export type PluginFamily = z.infer<typeof pluginFamily>;
export type InstalledPackage = {
  id: string;
  name: string;
  version: string;
  description: string;
  family: PluginFamily;
  enabled: boolean;
  bundled?: true;
  files: readonly string[];
  skills: readonly { name: string; file: string }[];
  taskTypeIds?: readonly string[];
  contributions?: PluginContributions;
  mcpServers: readonly { name: string; config: McpSourceInput | null; bearer?: boolean; localEntry?: string; oauth?: PluginOAuth;
    connectCard?: { title: string; description: string } }[];
};
export type PackagePreview = Pick<InstalledPackage, 'id' | 'name' | 'version' | 'family'> & { token: string; update?: boolean };
export type PackageUpload = { family: PluginFamily; bytes: Uint8Array };

export type PluginOverlay = { file: string; base: string; content: string; upstream: string | null; conflict: boolean };
export type PluginLayers = {
  overrides: PluginOverlay[]; notes: string;
  data: { typeId: string; label: string; installed: boolean; count: number }[];
};

export const PLUGIN_CHANNELS = {
  list: 'difm:plugins:list', changed: 'difm:plugins:changed',
  preview: 'difm:plugins:preview',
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
  list: () => Promise<InstalledPackage[]>;
  onChanged?: (input: { listener: () => void }) => () => void;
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
