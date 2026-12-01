import { z } from 'zod';

const text = z.string().trim().min(1).max(120);
const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u);
const httpsUrl = z.url({ protocol: /^https$/u }).max(2048).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
});
const httpsOrigin = httpsUrl.refine((value) => new URL(value).origin === value);

export const pluginChannel = z.object({
  server: name, binding: httpsOrigin, legacyAccounts: z.boolean().optional(), description: z.string().max(500), credentialInstructions: z.string().max(500),
  credentialLabel: text, helpUrl: httpsUrl.optional(), accountLabel: text, addressPrefix: z.string().max(10).default(''),
  pairingMessage: text, pairingCommand: text,
}).refine(({ pairingCommand }) => pairingCommand.includes('{code}'));

export const pluginOAuth = z.object({
  proxyServer: name.optional(), origins: z.array(httpsOrigin).max(8), readTools: z.array(name).max(128),
  confirmation: text, title: text, description: z.string().max(500), label: text, helpUrl: httpsUrl.optional(),
});

const sqlIdentifier = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u);
const scheduleUpgrade = z.object({
  handler: name, sourceField: name, urlTemplate: z.string().max(512).refine((value) => value.includes('{value}')),
  reader: name, seen: z.object({ table: sqlIdentifier, scheduleColumn: sqlIdentifier, sourceColumn: sqlIdentifier, keyColumn: sqlIdentifier }),
});

export const pluginContributions = z.object({
  displayName: text.optional(), desktopGuidance: z.string().max(3000).optional(),
  chatTools: z.record(name, text).optional(), channel: pluginChannel.optional(),
  feeds: z.record(name, z.object({ server: name, tool: name, label: text, origin: httpsOrigin })).optional(),
  surfaceUpgrades: z.array(z.object({ blockType: name, rows: name, unitField: name.optional(), unitPrefix: z.string().max(5).optional(),
    columns: z.array(z.object({ field: name, label: text, showUnit: z.boolean().optional() })).min(1).max(8),
    chart: z.object({ name, value: name, comparison: name.optional(), series: text, comparisonSeries: text.optional() }).optional(),
    source: z.object({ field: name, label: text }).optional(),
  })).max(5).optional(),
  replacesDigests: z.array(z.string().regex(/^[a-f0-9]{64}$/u)).max(20).optional(),
  tracker: z.object({ typeId: name, server: name, tool: name, identityFields: z.array(name).min(1).max(5),
    scopeField: name.optional(), referenceField: name.optional() }).optional(),
  scheduleUpgrade: scheduleUpgrade.optional(),
  oauth: z.record(name, pluginOAuth).optional(),
});

export type PluginContributions = z.output<typeof pluginContributions>;
export type PluginChannel = z.output<typeof pluginChannel>;
export type PluginOAuth = z.output<typeof pluginOAuth>;
