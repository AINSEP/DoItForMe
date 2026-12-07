import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions, type ToolRegistration } from '@jini-ai/core';
import { applyPluginCredentialCard, buildPluginCredentialForm } from '@jini-ai/ui/mcp-ui/credential-card';
import { z } from 'zod';
import { redactChatCredentials } from '../../contracts/chat-credentials.ts';
import { pluginId } from '../../contracts/plugins.ts';
import type { KeyDeclaration } from '../api-key-declarations.ts';
import type { bindApiKeys } from '../api-keys.ts';
import { mcpTokenForm } from '../external-mcp-elicitation.ts';
import { credentialPrincipalId, credentialSaveId, secretCardApp, tokenField, type SecretCards } from '../secret-cards.ts';

const identifier = z.string().regex(/^[\w.-]{1,120}$/u);
const label = z.string().trim().min(1).max(120).refine((text) => !redactChatCredentials({ text }).secretRedacted);
const target = z.string().regex(/^[\w.:-]{1,256}$/u);
const parameters = z.union([
  z.strictObject({ provider: identifier }), z.strictObject({ pluginId, target }),
  z.strictObject({ mcpId: identifier }), z.strictObject({ label }), z.strictObject({ target }),
]);

export const credentialToolDescription = 'Open the secure in-chat credential card whenever a key, token or OAuth client credential is needed or the user asks to save one. ' +
  'Use {provider} for a BYOK ID (openai, anthropic, google-gemini, deepinfra, openrouter), {pluginId,target} for a declared plugin credential, ' +
  '{mcpId} for a configured external MCP server, or {label} for a custom named key. Only pass public identifiers or a label. ' +
  'The user enters the value in the card. Never request or repeat credentials in chat, tool arguments, files, or logs.';

type Input = z.infer<typeof parameters>;
type CardContext = { context: ToolExecutionContext; options?: ToolExecutionOptions };
type Destination = KeyDeclaration | { customLabel: string; unconfigured?: boolean; pasted?: boolean };

function findDeclaration(input: Exclude<Input, { label: string }>, declarations: KeyDeclaration[]) {
  if ('provider' in input) return declarations.find(({ provider }) => provider === input.provider);
  if ('mcpId' in input) return declarations.find(({ externalId }) => externalId === input.mcpId);
  if ('pluginId' in input) {
    const plugin = declarations.filter((item) => item.plugin?.id === input.pluginId);
    return plugin.find((item) => [item.target, item.card?.providerId].includes(input.target)) ??
      plugin.find((item) => item.server?.server === input.target || (item.mode === 'channel' && [input.pluginId, 'token'].includes(input.target)));
  }
  return declarations.find(({ id }) => id === input.target);
}

function cardForm(declaration: KeyDeclaration, replacing: boolean) {
  const { card, server, label, description, keyLabel, fields } = declaration;
  if (server?.config.transport === 'http') {
    return applyPluginCredentialCard({ card, form: mcpTokenForm(server.config), app: secretCardApp });
  }
  if (card) {
    const form = buildPluginCredentialForm({ card, app: secretCardApp });
    return { ...form, fields: form.fields.map((field) => field.name === 'token' && keyLabel ? { ...field, label: keyLabel } : field) };
  }
  return {
    app: secretCardApp, title: `${replacing ? 'Replace' : 'Save'} ${label}${declaration.provider ? ' API key' : ''}`,
    description: credentialDescription(declaration),
    fields: [...cardFields(declaration, replacing, fields).map((field) => ({ kind: 'string' as const, ...field })),
      { ...tokenField, label: keyLabel ?? tokenField.label }],
    submitLabel: 'Save key',
  };
}

function cardFields({ externalConfig }: KeyDeclaration, replacing: boolean, fields: KeyDeclaration['fields']) {
  return replacing && externalConfig?.transport === 'stdio' ? [] : fields ?? [];
}

function credentialDescription({ mode, description }: KeyDeclaration) {
  return [description, 'The value goes directly to your encrypted vault.',
    mode === 'channel' && 'Connect the saved credential from API Keys when you are ready.'].filter(Boolean).join(' ');
}

function bindCardRequest({ cards, apiKeys }: { cards: SecretCards; apiKeys: ReturnType<typeof bindApiKeys> }) {
  return async (destination: Destination, { context, options }: CardContext) => {
    if ('customLabel' in destination) {
      const { name, current, save } = await apiKeys.captureCustom(label.parse(destination.customLabel), destination.pasted === true);
      const description = destination.unconfigured
        ? 'The integration is unavailable in this profile. Save its credential as a custom key in your encrypted vault.'
        : 'Save this credential as a custom key in your encrypted vault.';
      return cards.ask({ context, options, request: {
        form: { app: secretCardApp, title: `${current ? 'Replace' : 'Save'} ${name}`, description,
          fields: [tokenField], submitLabel: 'Save key' },
        save,
      } });
    }
    if (destination.mode !== 'key' && destination.mode !== 'channel') {
      throw new ToolInputError({ message: 'This connection uses browser sign-in. Open the API Keys dialog to connect it.' });
    }
    const capture = await apiKeys.capture(destination);
    return cards.ask({ context, options, request: { form: cardForm(destination, Boolean(capture.current)), save: capture.save } });
  };
}

function bindTool(resolveInput: (raw: unknown) => Promise<Destination>, open: ReturnType<typeof bindCardRequest>): ToolRegistration {
  return {
    descriptor: { id: credentialSaveId, sideEffects: 'mints-token', metadata: { approval: { class: 'replace-secret', confirmation: 'direct', input: 'human-form' } }, inputSchema: z.toJSONSchema(parameters), description: credentialToolDescription },
    policy: { authorize: ({ principal }) => principal.id === credentialPrincipalId ? 'allow' : 'deny' },
    handler: async (context, options) => open(await resolveInput(context.input), { context, options }),
  };
}

const credentialRequest = /^(?:(?:please|can you|could you|would you)\s+)*(?:save|add|store|set|update|replace|rotate|enter|configure)\s+(?:(?:my|an?|the)\s+)?(?:(api key|key|(?:bearer |api )?token|credential|client id|client secret)\s+(?:for|named|called)\s+(.+?)|(.+?)\s+(api key|key|(?:bearer |api )?token|credentials?|client id|client secret))(?:\s+please)?[.!?]*$/i;
const setupRequest = /^(?:(?:please|can you|could you|would you)\s+)*(?:connect(?: to)?|set up|configure)\s+(.+?)(?:\s+please)?[.!?]*$/i;
const separator = /[^\p{L}\p{N}]+/gu;
const aliases: Record<string, string> = {
  claude: 'anthropic', 'claude code': 'anthropic', google: 'google gemini', gemini: 'google gemini',
  brave: 'brave search', 'google mail': 'gmail',
};
const normalize = (name: string) => name.toLowerCase().replace(separator, ' ').trim();
const isKey = ({ mode }: KeyDeclaration) => mode === 'key' || mode === 'channel';
function pluginTargets(name: string, declarations: KeyDeclaration[]) {
  const exact = declarations.filter(({ plugin }) => plugin && [plugin.id, plugin.name].some((value) => normalize(value) === name));
  if (exact.length) return exact;
  const aliased = declarations.filter(({ credentialAliases }) => credentialAliases?.some((alias) => normalize(alias) === name));
  return new Set(aliased.map(({ plugin }) => plugin?.id)).size === 1 ? aliased : [];
}

function findTargets({ name, field, declarations }: { name: string; field?: string; declarations: KeyDeclaration[] }) {
  const normalized = normalize(name).replace(/(?: oauth| mcp(?: server| integration)?)$/u, '');
  const wanted = Object.hasOwn(aliases, normalized) ? aliases[normalized]! : normalized;
  const provider = declarations.find(({ provider, label }) => provider && [provider, label].some((value) => normalize(value) === wanted));
  if (provider) return provider.mode === 'key' ? [provider] : [];
  const matches = declarations.filter(({ target, label, externalId, card }) =>
    (target || externalId || card) && [label, target, ...(card ? [card.label] : [])].some((value) => value && normalize(value) === wanted));
  if (matches.length === 1) return matches.filter(isKey);
  const local = pluginTargets(wanted, declarations).filter(isKey);
  if (field?.toLowerCase().startsWith('client ')) {
    return local.filter(({ target }) => target === `oauth-${normalize(field).replaceAll(' ', '-')}`);
  }
  const oauthClientFields = local.filter(({ target }) => target === 'oauth-client-id' || target === 'oauth-client-secret');
  if (oauthClientFields.length) return oauthClientFields.sort((a, b) => a.target!.localeCompare(b.target!));
  return local.length === 1 ? local : [];
}

function requestDetails(prompt: string) {
  const cleaned = prompt.replaceAll('[token removed]', '').replace(/[\s:=`"']+$/u, '').trim();
  const request = credentialRequest.exec(cleaned);
  const name = request?.[2] ?? request?.[3];
  if (name) return { name, field: request?.[1] ?? request?.[4], custom: true };
  const setup = setupRequest.exec(cleaned)?.[1];
  if (setup) return { name: setup, custom: normalize(setup) === 'home assistant', unconfigured: true };
}

export function bindCredentialRequests({ cards, apiKeys }: Parameters<typeof bindCardRequest>[0]) {
  const open = bindCardRequest({ cards, apiKeys });
  const resolveInput = async (raw: unknown): Promise<Destination> => {
    const parsed = parameters.safeParse(raw);
    if (!parsed.success) throw new ToolInputError({ message: 'Provide a provider ID, plugin target, MCP server ID, or public custom label.' });
    const input = parsed.data;
    const destination = 'label' in input ? { customLabel: input.label } : findDeclaration(input, await apiKeys.declarations());
    if (!destination) throw new ToolInputError({ message: 'This credential target is unavailable. Check the installed plugins and integrations.' });
    return destination;
  };
  const resolve = async ({ prompt, secretRedacted }: { prompt: string; secretRedacted?: boolean }): Promise<Destination[]> => {
    const details = prompt.length <= 500 ? requestDetails(prompt) : undefined;
    if (details) {
      const declarations = await apiKeys.declarations();
      const found = findTargets({ ...details, declarations });
      if (found.length) return found;
      const named = label.safeParse(details.name.replace(/^["'`]|["'`]$/g, ''));
      if (named.success && details.custom) return [{ customLabel: named.data, unconfigured: details.unconfigured }];
    }
    return secretRedacted ? [{ customLabel: 'Pasted credential', pasted: true }] : [];
  };
  return { tool: bindTool(resolveInput, open), resolve, resolveInput, open };
}

export type CredentialRequests = ReturnType<typeof bindCredentialRequests>;
