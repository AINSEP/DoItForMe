import { z } from 'zod';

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
  /** Variables of a server that takes its credential and one-use write approval from its environment. */
  hostEnv: z.object({
    credential: z.string().regex(/^JINI_[A-Z_]{1,60}$/u), approval: z.string().regex(/^JINI_[A-Z_]{1,60}$/u),
    /** The server threads a reply on the message it answers. */
    replyContext: z.boolean().optional(),
    /** The longest text the server's schema takes. A longer send is refused before it starts, so it is not reported as unknown. */
    textLimit: z.number().int().positive().optional(),
  }).optional(),
}).refine(({ pairingCommand }) => pairingCommand.includes('{code}'));

export type PluginChannel = z.output<typeof pluginChannel>;
