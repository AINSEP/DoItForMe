import { defineCommand, jsonOutput, type Caller } from '@difm/commands';
import { ToolInputError, type ToolExecutionContext, type ToolExecutionOptions } from '@jini-ai/core';
import { applyPluginCredentialCard, buildPluginCredentialForm } from '@jini-ai/ui/mcp-ui/credential-card';
import { z } from 'zod';
import { pluginId } from '@difm/contracts';
import type { KeyDeclaration } from '../core/api-key-declarations.ts';
import type { bindApiKeys } from '../adapters/api-keys.ts';
import { type SecretCards } from '../adapters/secret-cards.ts';
import { secretCardApp, tokenField } from '../core/secret-card-fields.ts';

const identifier = z.string().regex(/^[\w.-]{1,120}$/u);
const labelText = z.string().trim().min(1).max(120);
const target = z.string().regex(/^[\w.:-]{1,256}$/u);
const inputs = (label: typeof labelText) => z.union([
  z.strictObject({ provider: identifier }), z.strictObject({ pluginId, target }),
  z.strictObject({ mcpId: identifier }), z.strictObject({ label }), z.strictObject({ target }),
]);

export const credentialToolDescription =
  'Open a secure in-chat credential card so the user can enter and save an API key, token, or OAuth client credential directly to the encrypted vault.\n' +
  'Use when: A key, token, or OAuth client credential is missing or the user asks to save, update, or replace one for a provider, plugin, MCP server, or custom label.\n' +
  'Don\'t use when: Saving a website username/password login — use logins.save instead; connecting an OAuth browser sign-in flow — use ui.open_keys instead; checking what keys are already saved — use secrets.list instead.\n' +
  'Arguments: Pass exactly one shape: { provider } (BYOK ID like openai, anthropic, google-gemini, deepinfra, openrouter), { pluginId, target } (declared plugin credential), { mcpId } (configured external MCP server ID), { target } (declared target ID), or { label } (public custom label, 1-120 chars). Never pass secret values.\n' +
  'Returns: Secure card completion result indicating whether the user saved, closed, failed, or let the credential card expire.\n' +
  'Side effects: Displays a secure credential form card in chat and, when submitted by the user, saves or replaces the encrypted secret in the vault. Does not expose the secret to the assistant.\n' +
  'Fails when: Throws CommandRefusal with code INPUT on invalid arguments, ToolInputError if the target is unavailable or requires browser OAuth sign-in instead of a key card, BUSY while undoing, or UNAVAILABLE if disabled.\n' +
  'Keywords: save api key, enter token, credential card, add secret. Examples: "I want to save my OpenAI API key"; "Let me enter a token for my Notion MCP server".';

type Input = z.infer<ReturnType<typeof inputs>>;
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

function cardForm(declaration: KeyDeclaration, replacing: boolean, mcpTokenForm: McpTokenForm) {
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

type McpTokenForm = (input: { label: string; url: string }) => {
  app: typeof secretCardApp; title: string; description: string; fields: typeof tokenField[]; submitLabel: string;
};
type CardPorts = { cards: SecretCards; apiKeys: Pick<ReturnType<typeof bindApiKeys>, 'capture' | 'captureCustom' | 'declarations'>; mcpTokenForm: McpTokenForm };

function bindCardRequest({ cards, apiKeys, mcpTokenForm }: CardPorts, label: typeof labelText) {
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
    return cards.ask({ context, options, request: { form: cardForm(destination, Boolean(capture.current), mcpTokenForm), save: capture.save } });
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

export function bindCredentialRequests<C extends Caller>(ports: CardPorts & { chatRun(caller: C): CardContext; isPublicLabel(text: string): boolean }) {
  const { apiKeys, chatRun, isPublicLabel } = ports;
  const label = labelText.refine(isPublicLabel);
  const parameters = inputs(label);
  const open = bindCardRequest(ports, label);
  const command = defineCommand<C>();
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
  const request = async (context: ToolExecutionContext, options?: ToolExecutionOptions) => open(await resolveInput(context.input), { context, options });
  const definition = command({ id: 'secrets.requestCredential', description: credentialToolDescription,
    input: parameters, inputSchema: z.toJSONSchema(parameters), risk: 'secret', output: jsonOutput,
    apply: (input, caller) => {
      const { context, options } = chatRun(caller);
      return request({ ...context, input }, options);
    },
  });
  return { definition, request, resolve, resolveInput, open };
}


export type CredentialRequests = Omit<ReturnType<typeof bindCredentialRequests>, 'definition'>;
