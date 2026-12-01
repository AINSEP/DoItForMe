import { z } from 'zod';
import type { McpSourceInput } from './external-mcp.ts';

export const pluginFamily = z.enum(['regular', 'agent']);
export const pluginId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
export const packageId = z.strictObject({ id: pluginId });
export const packageToggle = packageId.extend({ enabled: z.boolean() });
export const packageFile = packageId.extend({ file: z.string().min(1).max(512) });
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
  files: readonly string[];
  skills: readonly { name: string; file: string }[];
  mcpServers: readonly { name: string; config: McpSourceInput | null }[];
};
export type PackagePreview = Pick<InstalledPackage, 'id' | 'name' | 'version' | 'family'> & { token: string };
export type PackageUpload = { family: PluginFamily; bytes: Uint8Array };

export const PLUGIN_CHANNELS = {
  list: 'difm:plugins:list',
  preview: 'difm:plugins:preview',
  install: 'difm:plugins:install',
  toggle: 'difm:plugins:toggle',
  file: 'difm:plugins:file',
  connect: 'difm:plugins:connect',
} as const;

export interface PluginBridge {
  list: () => Promise<InstalledPackage[]>;
  preview: (input: PackageUpload) => Promise<PackagePreview>;
  install: (input: { token: string }) => Promise<void>;
  toggle: (input: { id: string; enabled: boolean }) => Promise<void>;
  connect: (input: { id: string; server: string }) => Promise<void>;
  file: (input: { id: string; file: string }) => Promise<string>;
}
