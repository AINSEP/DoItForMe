import { revisionBinding, CommandRefusal } from '@difm/commands';
import type { ToolDescriptor, ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import { z } from 'zod';
import { loginDelete, loginFill, loginLookup, loginManage, loginRedact, loginSave, tooShortToRedact, websiteOrigin, type LoginRedactResult,
  type BrowserControl, type LoginDraft, type LoginFill, type LoginRequest, type VaultLoginDestination } from '@difm/contracts';
import { defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { exportLogins, planLoginImport } from './login-csv.ts';
import { createLoginApprovals } from './login-approvals.ts';
import { type SecretCards } from '../adapters/secret-cards.ts';
import { credentialPrincipalId, secretCardApp } from '../core/secret-card-fields.ts';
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
  newId: () => string;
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
  let decision: 'approved' | 'declined' | 'abandoned' = 'abandoned';
  try {
    report?.({ pending: true });
    const approved = await ask({
      signal,
      descriptor: { id: 'logins.fill', metadata: { title: 'Allow saved sign-in?', actionVerb: 'Allow once',
        summary: submit ? 'Allow the assistant to fill and submit this sign-in form with the saved login.'
          : 'Allow the assistant to fill this sign-in form with the saved login.' } },
      details: [{ label: 'Website', value: display.site }, { label: 'Username or email', value: display.username }],
      remember: { label: 'Allow for this site', accepted: () => { remember = true; } },
    });
    decision = approved ? 'approved' : 'declined';
    return approved ? (remember ? 'always' : 'once') : 'deny';
  } finally { report?.({ pending: false, decision }); }
}

function supportsLoginTarget(input: LoginFill, caller: LoginCommandCaller) {
  return Boolean(input.computer) || caller.chatScope?.browserControl === 'codex-browser';
}

async function prepareFill(input: LoginFill, caller: LoginCommandCaller, { target, vault, approvals, unshareableOrigin, publicLoginText, auditLoginTarget }: FillPorts) {
  const { chatId, signal } = interactive(caller);
  if (!supportsLoginTarget(input, caller)) {
    return { status: 'unavailable', instruction: 'Saved browser logins require the shared Do It For Me Chrome tab selected for this turn.' };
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
async function redactTarget(input: { id: string } | z.infer<typeof loginDelete>, vault: Vault) {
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

/** The assistant's side of the Passwords tab's "move to Trash", always behind an approval card. */
function registerLoginDelete<C extends LoginCommandCaller>(registry: Pick<CommandRegistry<C>, 'register'>, { vault, changed, publicLoginText }: Ports) {
  const command = defineCommand<C>();
  registry.register(command({ output: jsonOutput, id: 'logins.delete', approvalCopy: { title: 'Delete this website login?', summary: 'Removes this saved login.', actionVerb: 'Delete' }, input: loginDelete, risk: 'destructive',
    approvalBinding: revisionBinding('1', 'logins.delete', loginDelete, async (input) => {
      const { id, revision } = await redactTarget(input, vault);
      return JSON.stringify([id, revision]);
    }),
    description: 'Move one saved website login to Trash after chat approval. The password is never shown.\nUse when: The user asks to remove a saved website login.\nDon\'t use when: Removing an API key or custom credential — use secrets.delete instead; listing logins — use logins.list instead.\nArguments: site (https origin such as https://example.com), optional username. Pass username if several logins share the site.\nReturns: Object with id, site and username of the removed login.\nSide effects: Moves the login to Trash, where it can be restored.\nFails when: Throws CommandRefusal with code INPUT if no login or several logins match; CHANGED if the login changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: delete saved password, remove website login, forget login. Examples: "Delete my saved login for example.com"; "Remove the old password for coverage-owner".',
    // The card names the account that was found, because the request may leave the username out.
    approval: async (input) => {
      const row = await redactTarget(input, vault);
      const account = publicLoginText(row.username) || '(no username)';
      return { title: 'Move website login to Trash', confirmLabel: 'Move to Trash',
        detail: `Move the saved login for ${publicLoginText(new URL(row.url).origin)}, username ${account}, to Trash. It can be restored from there.` };
    },
    apply: async (input) => {
      const row = await redactTarget(input, vault);
      await vault.remove({ id: row.id, expectedRevision: row.revision });
      changed();
      return { id: row.id, site: publicLoginText(new URL(row.url).origin), username: publicLoginText(row.username) };
    } }));
}

export function bindLoginCommands<C extends LoginCommandCaller>(registry: Pick<CommandRegistry<C>, 'register'>, ports: Ports) {
  const { vault, cards, changed, publicLoginText } = ports;
  const command = defineCommand<C>();
  const approvals = createLoginApprovals({ changed, newId: ports.newId });
  const apply = bindLoginManagement(ports, approvals);
  registry.register(command({ output: jsonOutput, id: 'logins.manage', input: loginManage, risk: 'secret', uiOnly: true,
    description: 'Manage saved website logins (list, write, reveal, delete, CSV preview/import/export, revoke site approval, pending approvals, decide) from the Passwords tab.\nUse when: Called by the desktop Passwords UI to manage stored website credentials.\nDon\'t use when: Acting as the chat assistant — this command is UI-only and secret; use logins.list, logins.save, logins.fill, or logins.set_redact_in_chat instead.\nArguments: Discriminated union by action ("list", "write", "reveal", "delete", "preview", "import", "export", "revoke", "pending", "decide") with the corresponding payload fields.\nReturns: Action-specific result (for example { rows, allowed } for list, { id } for write, { password } for reveal, { imported, skipped } for import, { csv } for export).\nSide effects: Mutates stored logins, site permissions, or pending login approvals depending on action; read-only for list, preview, export, pending, and reveal.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT if action payload is invalid or expectedRevision does not match on reveal, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: manage passwords, website logins tab, import csv passwords, reveal password. Examples: "Import my passwords CSV in the Passwords tab"; "Revoke auto-login permission for a site".', apply }));
  registry.register(command({ output: jsonOutput, id: 'logins.set_redact_in_chat', input: loginRedact,
    approvalBinding: revisionBinding('1', 'logins.set_redact_in_chat', loginRedact, async (input) => {
      const { id, revision } = await redactTarget(input, vault);
      return JSON.stringify([id, revision]);
    }),
    description: 'Turn "Redact in chat" on or off for one saved website password so the exact password is hidden as [REDACTED] in chat, logs, and tool results.\nUse when: Enabling or disabling chat redaction for a specific saved website login (off by default).\nDon\'t use when: Toggling chat redaction for an API key or custom vault credential — use secrets.set_redact_in_chat instead; finding a login id — use logins.list instead.\nArguments: Either { id (login UUID), on (boolean) } or { site (https origin such as https://example.com), optional username, on (boolean) }. Pass username if multiple logins share the site.\nReturns: Object with id, site (origin), username, and redactInChat (boolean).\nSide effects: Updates the login\'s redactInChat flag in the vault and notifies listeners. Turning it off requires owner approval when called by the agent (destructive risk).\nFails when: Throws CommandRefusal with code INPUT if id/site is not found, site is not a valid https/localhost origin, multiple logins match without username, or on is true for a password under 8 chars (or under 12 letters only); CHANGED if revision changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: redact password, hide website password in chat, mask login password. Examples: "Hide my GitHub password in chat and logs"; "Turn off chat redaction for my example.com login".',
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
  registerLoginDelete(registry, ports);
  registry.register(command({ output: jsonOutput, id: 'logins.list', input: loginLookup, risk: 'read',
    description: 'List saved website login IDs and usernames matching one exact site origin without returning passwords.\nUse when: Finding a saved login\'s id before calling logins.fill or logins.set_redact_in_chat in an interactive browser-capable chat.\nDon\'t use when: Listing saved API keys or vault tokens — use secrets.list instead; saving a new website login — use logins.save instead.\nArguments: site (required https or localhost http origin string, e.g. "https://example.com").\nReturns: Array of { id, site, username } objects matching the exact origin. Never returns passwords.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if called outside an interactive browser-capable assistant chat or if site is not a valid origin, or UNAVAILABLE if disabled.\nKeywords: saved logins, website accounts, find login id, password vault lookup. Examples: "Do I have a saved login for github.com?"; "Check which accounts are saved for this website".',
    apply: async ({ site }, caller) => {
      interactive(caller);
      return (await vault.entries()).flatMap(({ summary }) => loginSites(summary).includes(site)
        ? [{ id: summary.id, site: publicLoginText(site), username: publicLoginText(summary.username) }] : []);
    } }));
  registry.register(command({ output: jsonOutput, id: 'logins.save', input: loginSave, risk: 'secret',
    description: 'Open a secure in-chat card for the user to save a website login password directly to the vault.\nUse when: The user wants to save a new website login for a specific site origin in an interactive browser-capable chat.\nDon\'t use when: Saving an API key, token, or OAuth client credential — use secrets.requestCredential instead; filling an already-saved login into a page — use logins.fill instead.\nArguments: site (required https or localhost http origin string) and optional username (public username or email, max 320 chars). Never pass a password.\nReturns: Secure card completion result containing the saved login status/id.\nSide effects: Presents an encrypted login form card to the user; if submitted, saves the login to the vault and notifies listeners.\nFails when: Throws CommandRefusal with code INPUT if called outside an interactive browser-capable chat, site is invalid, or the submitted site does not match the requested origin; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: save website login, store password, add site password, login card. Examples: "Save my login for example.com"; "Let me store my username and password for this site".',
    apply: (data, caller) => askToSave(data, interactive(caller).tool, { vault, cards, changed }) }));
  registry.register(command({ output: jsonOutput, id: 'logins.fill', input: loginFill, risk: 'secret',
    description: 'Fill (and optionally submit) a website sign-in form using a saved login after origin verification and owner approval.\nUse when: Signing into a website in the shared Do It For Me Chrome tab or computer target after finding the login id with logins.list and capturing fresh element refs from a browser snapshot.\nDon\'t use when: Listing saved logins — use logins.list instead; saving a new website login — use logins.save instead; typing non-secret text into ordinary inputs — use browser/page fill tools instead.\nArguments: id (required login UUID from logins.list) plus either browser snapshot refs (usernameRef, passwordRef, optional submitRef matching r<8-hex>-<num>) or computer ({ app, window, usernameElement, passwordElement }). Do not mix browser refs and computer.\nReturns: Object with status ("filled", "submitted", "denied", "unavailable", "origin_mismatch", or "human_action_required") and optional reason or instruction.\nSide effects: Prompts for owner approval unless the site is already permitted, fills credentials directly into the target form (and submits if submitRef is set), records last-used timestamp, and optionally saves site permission.\nFails when: Throws CommandRefusal with code INPUT if called outside an interactive browser-capable chat or arguments violate ref/computer rules, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: fill login, sign in with saved password, autofill credentials, log into site. Examples: "Sign me into this website using my saved login"; "Fill my username and password on this login page".',
    apply: (input, caller) => useLogin(input, caller, { ...ports, approvals }) }));
  return approvals.close;
}
