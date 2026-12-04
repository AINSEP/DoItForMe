import { z } from 'zod';
import { pluginUi } from './plugin-ui.ts';
import { audioVoice } from './audio.ts';

const text = z.string().trim().min(1).max(120);
const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u);
const httpsUrl = z.url({ protocol: /^https$/u }).max(2048).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
});
const httpsOrigin = z.url({ protocol: /^https$/u }).refine((value) => new URL(value).origin === value);
const oauthEndpoint = z.url({ protocol: /^https$/u }).refine((value) => {
  const { username, password, hash } = new URL(value);
  return !username && !password && !hash;
});

export const pluginChannel = z.object({
  server: name, binding: httpsOrigin, legacyAccounts: z.boolean().optional(), attachments: z.boolean().optional(), phoneTasks: z.boolean().optional(), description: z.string().max(500), credentialInstructions: z.string().max(500),
  webhook: z.object({ port: z.number().int().min(1024).max(65535), signatureHeader: z.string().regex(/^[a-z0-9-]{1,64}$/u) }).optional(),
  credentialLabel: text, helpUrl: httpsUrl.optional(), accountLabel: text, addressPrefix: z.string().max(10).default(''),
  pairingMessage: text, pairingCommand: text,
  setupHelp: z.object({ url: oauthEndpoint, label: text }).optional(),
  continuous: z.boolean().optional(),
  replyResults: z.boolean().optional(),
  allowPairedSenderAcrossChats: z.boolean().optional(),
}).refine(({ pairingCommand }) => pairingCommand.includes('{code}'));

export const pluginOAuth = z.object({
  proxyServer: name.optional(), origins: z.array(httpsOrigin).max(8), readTools: z.array(name).max(128),
  confirmation: z.string().trim().min(1).max(500), title: text, description: z.string().max(500), label: text, helpUrl: httpsUrl.optional(),
  registration: z.object({
    authorizationEndpoint: oauthEndpoint, tokenEndpoint: oauthEndpoint,
    scopes: z.array(z.string().regex(/^\S{1,256}$/u)).min(1).max(16),
    clientIdTarget: name, clientSecretTarget: name.optional(),
    authMethod: z.enum(['none', 'client_secret_basic', 'client_secret_post']),
  }).refine(({ clientSecretTarget, authMethod }) => (authMethod !== 'none') === Boolean(clientSecretTarget)).optional(),
}).refine(({ registration, origins }) => !registration || [registration.authorizationEndpoint, registration.tokenEndpoint]
  .every((endpoint) => origins.includes(new URL(endpoint).origin)));

const sqlIdentifier = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u);
const scheduleUpgrade = z.object({
  handler: name, sourceField: name, urlTemplate: z.string().max(512).refine((value) => value.includes('{value}')),
  reader: name, seen: z.object({ table: sqlIdentifier, scheduleColumn: sqlIdentifier, sourceColumn: sqlIdentifier, keyColumn: sqlIdentifier }),
});

const pluginAudio = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('browser'), transcribe: z.boolean().optional(), synthesize: z.boolean().optional() }),
  z.object({ kind: z.literal('server'), server: name, transcribe: name.optional(), synthesize: name.optional(),
    credentialLabel: text.optional(), voices: z.array(audioVoice).max(32).optional() }),
]).refine(({ transcribe, synthesize }) => Boolean(transcribe || synthesize));
export const speechToTextProvider = z.object({
  server: name, tool: name, credentialTarget: name, origin: httpsOrigin,
  maxBytes: z.number().int().positive().max(512 * 1024 * 1024),
});

const scopedControls = z.strictObject({
  server: name, inventoryTool: name, reviewTool: name, tools: z.record(name, text),
  endpointLabel: text, tokenLabel: text, collectionsLabel: text, resourcesLabel: text,
  instructions: z.string().trim().min(1).max(500),
});

const feedUrlTemplate = z.string().max(2048).refine((value) => {
  const parts = value.split('{value}');
  if (parts.length !== 2 || !parts[0]?.startsWith('https://')) return false;
  const url = URL.parse(value.replace('{value}', 'feed-identifier'));
  return Boolean(url && !url.username && !url.password && url.pathname.includes('feed-identifier'));
});
const jsonPath = z.array(name).min(1).max(8);
const feedFallback = z.strictObject({
  source: feedUrlTemplate,
  fallbacks: z.array(feedUrlTemplate).min(1).max(3),
  json: z.strictObject({ url: feedUrlTemplate, rows: jsonPath, id: jsonPath, title: jsonPath, link: jsonPath, summary: jsonPath.optional() }).optional(),
});

export const pluginContributions = z.object({
  ui: pluginUi.optional(), toolKeywords: z.record(name, z.union([z.string().max(240), z.array(z.string().max(240)).max(200)])).optional(),
  displayName: text.optional(), recommendedForSetup: z.boolean().optional(),
  /** Start this bundled plugin enabled when first installed. */
  enabledByDefault: z.boolean().optional(), desktopGuidance: z.string().max(3000).optional(),
  actions: z.record(name, z.object({ label: text, quote: name, credentials: z.record(name, name) })).optional(),
  postWrite: z.object({
    tool: name, label: text, settingsFile: z.string().regex(/^skills\/[a-z0-9-]+\/[a-z0-9-]+\.md$/u),
    commands: z.record(name, z.array(name).max(8)), nativeTools: z.record(name, z.array(name).max(8)),
  }).optional(),
  computerUse: z.strictObject({ adapter: z.string().regex(/^[\w-]+\.mjs$/u), mcp: z.string().regex(/^[\w-]+\.mjs$/u) }).optional(),
  chatTools: z.record(name, text).optional(),
  chatToolCredentials: z.record(name, z.object({ target: name, argument: name, value: text })).optional(),
  speechToText: speechToTextProvider.optional(),
  scopedControls: scopedControls.optional(),
  channel: pluginChannel.optional(),
  audio: pluginAudio.optional(),
  feedFallbacks: z.array(feedFallback).max(12).optional(),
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
}).superRefine(({ scopedControls, chatTools }, ctx) => {
  if (!scopedControls) return;
  const { inventoryTool, reviewTool, tools } = scopedControls;
  const internal = [inventoryTool, reviewTool];
  if (inventoryTool === reviewTool || internal.some((tool) => Object.hasOwn(tools, tool)) ||
    [...internal, ...Object.keys(tools)].some((tool) => chatTools && Object.hasOwn(chatTools, tool))) {
    ctx.addIssue({ code: 'custom', path: ['scopedControls'], message: 'Use distinct names for reads, controls, and internal tools.' });
  }
});

export type PluginContributions = z.output<typeof pluginContributions>;
export type PluginChannel = z.output<typeof pluginChannel>;
export type PluginOAuth = z.output<typeof pluginOAuth>;
