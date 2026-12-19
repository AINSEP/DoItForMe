import { revisionBinding, CommandRefusal } from '@difm/commands';
import type { ToolDescriptor, ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import { z } from 'zod';
import { loginFill, loginLookup, loginManage, loginRedact, loginSave, tooShortToRedact, websiteOrigin, type LoginRedactResult,
  type BrowserControl, type LoginDraft, type LoginFill, type LoginRequest, type VaultLoginDestination } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { exportLogins, planLoginImport } from './login-csv.ts';
import { createLoginApprovals } from './login-approvals.ts';
import { credentialPrincipalId, secretCardApp, type SecretCards } from '../adapters/secret-cards.ts';
import type { DesktopSecrets } from '../adapters/secrets.ts';
import { loginSites } from '../core/login-sites.ts';

type Vault = DesktopSecrets['logins'];
type LoginReview = {
  descriptor: Pick<ToolDescriptor, 'id' | 'metadata'>;
  details: readonly { label: string; value: string }[];
  remember: { label: string; accepted: () => void };
  signal: AbortSignal;
};
export type LoginCommandCaller = Caller & {
  chatScope?: { browserChat?: boolean; browserControl?: BrowserControl; task?: unknown; libraryChatId?: string; approveInChat?: (proposal: LoginReview) => Promise<boolean> };
  tool?: { context: ToolExecutionContext; options?: ToolExecutionOptions };
};
type LoginDisplay = { site: string; username: string };
type Ports = {
  vault: Vault; cards: SecretCards; target: VaultLoginDestination;
  auditLoginTarget(input: LoginDisplay & { needsApproval: boolean }): void;
  publicLoginText(input: string): string;
  redactData<T>(value: T): T;
  changed(): void;
  unshareableOrigin?: string;
};

function interactive(caller: LoginCommandCaller) {
  if (caller.actor !== 'agent' || !caller.chatScope?.browserChat || caller.chatScope.task ||
      caller.tool?.context.principal.id !== credentialPrincipalId || !caller.chatScope.libraryChatId || !caller.signal) {
    throw new CommandRefusal('INPUT', 'Website logins are available in an interactive browser-capable assistant chat.');
  }
  return { chatId: caller.chatScope.libraryChatId, signal: caller.signal, tool: caller.tool };
}

function askToSave({ site, username }: z.infer<typeof loginSave>, tool: {
  context: ToolExecutionContext; options?: ToolExecutionOptions;
}, { vault, cards, changed }: Pick<Ports, 'vault' | 'cards' | 'changed'>) {
  return cards.ask({ ...tool, request: {
    form: { app: secretCardApp, title: 'Save website login', description: 'Enter the website password directly into this secure card.',
      fields: [
        { kind: 'string', name: 'site', label: 'Website', hint: site, secret: false, required: false },
        { kind: 'string', name: 'username', label: 'Username or email', hint: username, secret: false, required: false },
        { kind: 'string', name: 'token', label: 'Password', secret: true, required: true },
      ], submitLabel: 'Save login' },
    save: async ({ value, fields, signal }) => {
      signal.throwIfAborted();
      const url = fields.site || site;
      if (websiteOrigin(url) !== site) throw new CommandRefusal('INPUT', 'Use the website shown in the credential request.');
      const [id] = await vault.save([{ name: '', url, username: fields.username || username || '', password: value, note: '', extraOrigins: [] }]);
      changed();
      return id!;
    },
  } });
}

type FillPorts = Pick<Ports, 'target' | 'vault' | 'changed' | 'unshareableOrigin' | 'publicLoginText' | 'auditLoginTarget' | 'redactData'> & {
  approvals: ReturnType<typeof createLoginApprovals>;
};

async function approveLogin(display: { site: string; username: string }, submit: boolean, caller: LoginCommandCaller, approvals: FillPorts['approvals']) {
  const ask = caller.chatScope?.approveInChat;
  if (!ask || !caller.signal) return approvals.ask({ ...display, submit }, caller);
  return approveInChat(ask, caller.signal, display, submit, caller.tool?.options?.onApprovalStateChange);
}

async function approveInChat(ask: NonNullable<NonNullable<LoginCommandCaller['chatScope']>['approveInChat']>, signal: AbortSignal,
  display: { site: string; username: string }, submit: boolean, report: ToolExecutionOptions['onApprovalStateChange']) {
  let remember = false;
  let approved = false;
  try {
    report?.({ pending: true });
    approved = await ask({
      signal,
      descriptor: { id: 'logins.fill', metadata: { title: 'Allow saved sign-in?', actionVerb: 'Allow once',
        summary: submit ? 'Allow the assistant to fill and submit this sign-in form with the saved login.'
          : 'Allow the assistant to fill this sign-in form with the saved login.' } },
      details: [{ label: 'Website', value: display.site }, { label: 'Username or email', value: display.username }],
      remember: { label: 'Allow for this site', accepted: () => { remember = true; } },
    });
    return approved ? (remember ? 'always' : 'once') : 'deny';
  } finally { report?.({ pending: false, decision: approved ? 'approved' : 'declined' }); }
}

function supportsLoginTarget(input: LoginFill, caller: LoginCommandCaller) {
  return Boolean(input.computer) || caller.chatScope?.browserControl === 'codex-browser';
}

async function prepareFill(input: LoginFill, caller: LoginCommandCaller, { target, vault, approvals, unshareableOrigin, publicLoginText, auditLoginTarget }: FillPorts) {
  const { chatId, signal } = interactive(caller);
  if (!supportsLoginTarget(input, caller)) {
    return { status: 'unavailable', instruction: 'Saved browser logins require the shared DIFM Chrome tab selected for this turn.' };
  }
  const entry = await vault.read(input.id);
  const destination = await target(input, chatId, signal);
  if (!entry || !destination) return { status: 'unavailable', instruction: 'Open the sign-in form in an active browser provider and take a fresh snapshot.' };
  const site = destination.origin;
  const username = publicLoginText(entry.data.username);
  const matching = site !== unshareableOrigin && loginSites(entry.data).includes(site);
  const alreadyAllowed = matching && vault.permits(site);
  const display = { site: publicLoginText(site), username };
  auditLoginTarget({ ...display, needsApproval: matching && !alreadyAllowed });
  if (!matching) return { status: 'denied', reason: 'origin_mismatch' };
  const decision = alreadyAllowed ? 'existing' : await approveLogin(display, Boolean(input.submitRef), caller, approvals);
  if (decision === 'deny') return { status: 'denied', reason: 'owner_declined' };
  return { destination, signal, decision, revision: entry.row.revision, site };
}

async function useLogin(input: LoginFill, caller: LoginCommandCaller, ports: FillPorts) {
  const prep = await prepareFill(input, caller, ports);
  if (!prep.destination) return prep;
  const { destination, signal, decision, revision, site } = prep;
  const { vault, changed } = ports;
  signal.throwIfAborted();
  const current = await vault.read(input.id);
  if (!current || current.row.revision !== revision || (decision === 'existing' && !vault.permits(site))) {
    return { status: 'denied', reason: 'login_changed' };
  }
  const result = await destination.fill(selectedCredentials(input, current.data), signal);
  if (result.status === 'filled' || result.status === 'submitted') {
    if (decision === 'always') vault.permit(site);
    vault.markUsed(input.id);
    changed();
  }
  return ports.redactData(result);
}

function selectedCredentials(input: LoginFill, data: LoginDraft) {
  return {
    ...(input.usernameRef || input.computer?.usernameElement ? { username: data.username } : {}),
    ...(input.passwordRef || input.computer?.passwordElement ? { password: data.password } : {}),
  };
}

function bindLoginManagement({ vault, changed, publicLoginText }: Pick<Ports, 'vault' | 'changed' | 'publicLoginText'>, approvals: ReturnType<typeof createLoginApprovals>) {
  const summaries = async () => (await vault.entries()).map(({ summary }) => summary);
  const apply = {
    list: async () => ({ rows: await summaries(), allowed: vault.allowed() }),
    pending: approvals.list,
    decide: approvals.decide,
    reveal: async ({ version }: Extract<LoginRequest, { action: 'reveal' }>) => {
      const entry = await vault.read(version.id);
      if (!entry || version.expectedRevision !== entry.row.revision) throw new CommandRefusal('INPUT', 'The website login changed.');
      return { password: entry.data.password };
    },
    write: async ({ data }: Extract<LoginRequest, { action: 'write' }>) => {
      const [id] = await vault.save([data]);
      changed();
      return { id };
    },
    delete: async ({ version }: Extract<LoginRequest, { action: 'delete' }>) => { await vault.remove(version); changed(); },
    revoke: ({ site }: Extract<LoginRequest, { action: 'revoke' }>) => { vault.revoke(site); changed(); },
    preview: async ({ csv }: Extract<LoginRequest, { action: 'preview' }>) => ({ rows: planLoginImport({ csv, rows: await summaries(), duplicates: 'skip' }, publicLoginText).rows }),
    import: async ({ csv, duplicates }: Extract<LoginRequest, { action: 'import' }>) => {
      const { rows, writes } = planLoginImport({ csv, rows: await summaries(), duplicates }, publicLoginText);
      await vault.save(writes);
      changed();
      return { imported: writes.length, skipped: rows.length - writes.length };
    },
    export: async () => ({ csv: exportLogins(await vault.entries()) }),
  };
  let tail: Promise<unknown> = Promise.resolve();
  return <Input extends LoginRequest>(input: Input) => {
    // Mutations and import planning share a serial queue so duplicate decisions use current data.
    const perform = () => (apply[input.action] as (request: LoginRequest) => unknown)(input);
    if (!['write', 'delete', 'import'].includes(input.action)) return perform();
    const next = tail.then(perform);
    // Registry dispatch reports the rejection through the original returned promise. This only reopens the queue.
    tail = next.then(() => undefined, () => undefined);
    return next;
  };
}

/** Finds the one login a redaction toggle names, by id or by site plus optional username. */
async function redactTarget(input: z.infer<typeof loginRedact>, vault: Vault) {
  const rows = (await vault.entries()).map(({ summary }) => summary);
  if ('id' in input) {
    const row = rows.find(({ id }) => id === input.id);
    if (!row) throw new CommandRefusal('INPUT', 'No saved website login has that id.');
    return row;
  }
  const site = websiteOrigin(input.site);
  if (!site) throw new CommandRefusal('INPUT', 'Pass the website as an https origin, for example https://example.com.');
  const matches = rows.filter((row) => loginSites(row).includes(site) && (input.username === undefined || row.username === input.username));
  if (!matches.length) throw new CommandRefusal('INPUT', 'No saved website login matches that site and username.');
  if (matches.length > 1) throw new CommandRefusal('INPUT', 'Several saved logins match that site. Pass the exact username too.');
  return matches[0]!;
}

export function bindLoginCommands<C extends LoginCommandCaller>(registry: Pick<CommandRegistry<C>, 'register'>, ports: Ports) {
  const { vault, cards, changed, publicLoginText } = ports;
  const command = defineCommand<C>();
  const approvals = createLoginApprovals(changed);
  const apply = bindLoginManagement(ports, approvals);
  registry.register(command({ output: jsonOutput, id: 'logins.manage', input: loginManage, risk: 'secret', uiOnly: true,
    description: 'Manage website credentials from the Passwords tab.', apply }));
  registry.register(command({ output: jsonOutput, id: 'logins.set_redact_in_chat', input: loginRedact,
    approvalBinding: revisionBinding('1', 'logins.set_redact_in_chat', loginRedact, async (input) => {
      const { id, revision } = await redactTarget(input, vault);
      return JSON.stringify([id, revision]);
    }),
    description: 'Turn "Redact in chat" on or off for one saved website password. Off by default. When on, the exact password is hidden as [REDACTED] in chat, logs and tool results. Name the login by site origin plus username, or by id. Passwords under 8 characters, or under 12 letters only, cannot be turned on. Turning it off needs owner approval.',
    risk: 'local-reversible', riskFor: ({ on }, { actor }) => actor === 'agent' && !on ? 'destructive' : 'local-reversible',
    approvalCopy: { title: 'Stop hiding a website password in chat', summary: 'The exact password will no longer be replaced by [REDACTED] in chat, logs and tool results.', actionVerb: 'Turn off' },
    approvalDetails: ({ on, ...login }) => ({ ...login, redactInChat: on }),
    apply: async (input): Promise<LoginRedactResult> => {
      const row = await redactTarget(input, vault);
      if (input.on && row.redactable === false) throw new CommandRefusal('INPUT', tooShortToRedact);
      await vault.setRedactInChat({ id: row.id, on: input.on });
      changed();
      return { id: row.id, site: publicLoginText(new URL(row.url).origin), username: publicLoginText(row.username), redactInChat: input.on };
    } }));
  registry.register(command({ output: jsonOutput, id: 'logins.list', input: loginLookup, risk: 'read',
    description: 'List saved login IDs, site and usernames for one exact origin. Never returns passwords.',
    apply: async ({ site }, caller) => {
      interactive(caller);
      return (await vault.entries()).flatMap(({ summary }) => loginSites(summary).includes(site)
        ? [{ id: summary.id, site: publicLoginText(site), username: publicLoginText(summary.username) }] : []);
    } }));
  registry.register(command({ output: jsonOutput, id: 'logins.save', input: loginSave, risk: 'secret',
    description: 'Open a secure website login card. Pass only site origin and optional public username.',
    apply: (data, caller) => askToSave(data, interactive(caller).tool, { vault, cards, changed }) }));
  registry.register(command({ output: jsonOutput, id: 'logins.fill', input: loginFill, risk: 'secret',
    description: 'Fill the referenced website sign-in fields with a saved login. Use refs from the active browser snapshot. With submitRef, also submit the same-origin login form. User approval and exact origin required.',
    apply: (input, caller) => useLogin(input, caller, { ...ports, approvals }) }));
  return approvals.close;
}
