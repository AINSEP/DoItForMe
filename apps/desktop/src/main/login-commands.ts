import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import type { ToolExecutionContext, ToolExecutionOptions } from '@jini-ai/core';
import { z } from 'zod';
import { loginChannel, loginFill, loginLookup, loginManage, loginSave, websiteOrigin,
  type LoginDraft, type LoginFill, type LoginRequest, type LoginTarget } from '../contracts/logins.ts';
import { redactData } from '../contracts/redaction.ts';
import { jsonOutput, command } from './commands/actions.ts';
import { userCall, type CommandCaller, type DesktopRegistry } from './commands/service.ts';
import { auditLoginTarget } from './command-activity.ts';
import { exportLogins, planLoginImport } from './login-csv.ts';
import { createLoginApprovals } from './login-approvals.ts';
import { credentialPrincipalId, secretCardApp, type SecretCards } from './secret-cards.ts';
import type { DesktopSecrets } from './secrets.ts';
import { loginSites, publicLoginText } from './website-logins.ts';

type Vault = DesktopSecrets['logins'];
type Ports = {
  vault: Vault; cards: SecretCards; registry: DesktopRegistry;
  ipcMain: Pick<IpcMain, 'handle'>; assertSender: (input: { event: IpcMainInvokeEvent }) => void;
  target(input: LoginFill, chatId: string, signal: AbortSignal): Promise<LoginTarget | undefined>;
  changed(): void;
  unshareableOrigin?: string;
};

function interactive(caller: CommandCaller) {
  if (caller.actor !== 'agent' || !caller.chatScope?.browserChat || caller.chatScope.task ||
      caller.tool?.context.principal.id !== credentialPrincipalId || !caller.chatScope.libraryChatId || !caller.signal) {
    throw new Error('Website logins are available in an interactive browser-capable assistant chat.');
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
      if (websiteOrigin(url) !== site) throw new Error('Use the website shown in the credential request.');
      const [id] = await vault.save([{ name: '', url, username: fields.username || username || '', password: value, note: '', extraOrigins: [] }]);
      changed();
      return id!;
    },
  } });
}

type FillPorts = Pick<Ports, 'target' | 'vault' | 'changed' | 'unshareableOrigin'> & {
  approvals: ReturnType<typeof createLoginApprovals>;
};

async function approveLogin(display: { site: string; username: string }, submit: boolean, caller: CommandCaller, approvals: FillPorts['approvals']) {
  const ask = caller.chatScope?.approveInChat;
  if (!ask || !caller.signal) return approvals.ask({ ...display, submit }, caller);
  return approveInChat(ask, caller.signal, display, submit, caller.tool?.options?.onApprovalStateChange);
}

async function approveInChat(ask: NonNullable<NonNullable<CommandCaller['chatScope']>['approveInChat']>, signal: AbortSignal,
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

async function prepareFill(input: LoginFill, caller: CommandCaller, { target, vault, approvals, unshareableOrigin }: FillPorts) {
  const { chatId, signal } = interactive(caller);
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

async function useLogin(input: LoginFill, caller: CommandCaller, ports: FillPorts) {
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
  return redactData(result);
}

function selectedCredentials(input: LoginFill, data: LoginDraft) {
  return {
    ...(input.usernameRef || input.computer?.usernameElement ? { username: data.username } : {}),
    ...(input.passwordRef || input.computer?.passwordElement ? { password: data.password } : {}),
  };
}

function bindLoginManagement({ vault, changed }: Pick<Ports, 'vault' | 'changed'>, approvals: ReturnType<typeof createLoginApprovals>) {
  const summaries = async () => (await vault.entries()).map(({ summary }) => summary);
  const apply = {
    list: async () => ({ rows: await summaries(), allowed: vault.allowed() }),
    pending: approvals.list,
    decide: approvals.decide,
    reveal: async ({ version }: Extract<LoginRequest, { action: 'reveal' }>) => {
      const entry = await vault.read(version.id);
      if (!entry || version.expectedRevision !== entry.row.revision) throw new Error('The website login changed.');
      return { password: entry.data.password };
    },
    write: async ({ data }: Extract<LoginRequest, { action: 'write' }>) => {
      const [id] = await vault.save([data]);
      changed();
      return { id };
    },
    delete: async ({ version }: Extract<LoginRequest, { action: 'delete' }>) => { await vault.remove(version); changed(); },
    revoke: ({ site }: Extract<LoginRequest, { action: 'revoke' }>) => { vault.revoke(site); changed(); },
    preview: async ({ csv }: Extract<LoginRequest, { action: 'preview' }>) => ({ rows: planLoginImport({ csv, rows: await summaries(), duplicates: 'skip' }).rows }),
    import: async ({ csv, duplicates }: Extract<LoginRequest, { action: 'import' }>) => {
      const { rows, writes } = planLoginImport({ csv, rows: await summaries(), duplicates });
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
    tail = next.catch(() => {});
    return next;
  };
}

export function registerLoginCommands(ports: Ports) {
  const { registry, vault, cards, changed, ipcMain, assertSender } = ports;
  const approvals = createLoginApprovals(changed);
  const apply = bindLoginManagement(ports, approvals);
  registry.register(command({ output: jsonOutput, id: 'logins.manage', input: loginManage, risk: 'secret', uiOnly: true,
    description: 'Manage website credentials from the Passwords tab.', apply }));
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
  ipcMain.handle(loginChannel, async (event, raw: unknown) => {
    assertSender({ event });
    try { return await registry.invoke('logins.manage', raw, userCall()) ?? undefined; }
    catch { throw new Error('Could not complete the password action. Check the form and try again.'); }
  });
  return approvals.close;
}
