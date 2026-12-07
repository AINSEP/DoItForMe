import { z } from 'zod';
import { secretValue, secretVersion } from './secrets.ts';

export function websiteOrigin(value: string) {
  if (!URL.canParse(value)) return;
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return;
  return url.origin;
}

export const loginOrigin = z.string().trim().min(1).max(2048).refine((value) => websiteOrigin(value) !== undefined)
  .transform((value) => websiteOrigin(value)!);
const loginUrl = z.string().trim().max(2048).refine((value) => websiteOrigin(value) !== undefined)
  .transform((value) => { const url = new URL(value); return url.origin + url.pathname; });
const username = z.string().trim().max(320);
export const loginDraft = z.strictObject({
  name: z.string().trim().max(120),
  url: loginUrl,
  extraOrigins: z.array(loginOrigin).max(20),
  username, password: secretValue, note: z.string().max(8192),
});
export const loginWrite = loginDraft.extend({ password: secretValue.optional(), version: secretVersion.optional() })
  .refine(({ password, version }) => password !== undefined || version !== undefined);
export const loginLookup = z.strictObject({ site: loginOrigin });
export const loginSave = loginLookup.extend({ username: username.optional() });
const fieldRef = z.string().regex(/^r[0-9a-f]{8}-[1-9][0-9]{0,5}$/u);
export const loginFill = z.strictObject({
  id: z.uuid(), usernameRef: fieldRef.optional(), passwordRef: fieldRef.optional(), submitRef: fieldRef.optional(),
  computer: z.strictObject({ app: z.string().max(128), window: z.string().max(128),
    usernameElement: z.string().min(1).max(128).optional(), passwordElement: z.string().min(1).max(128).optional() }).optional(),
}).refine(({ usernameRef, passwordRef, submitRef, computer }) => computer
  ? !usernameRef && !passwordRef && !submitRef && Boolean(computer.usernameElement || computer.passwordElement)
  : Boolean(usernameRef || passwordRef));
export type LoginFill = z.infer<typeof loginFill>;

export const loginManage = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('write'), data: loginWrite }),
  z.strictObject({ action: z.literal('reveal'), version: secretVersion }),
  z.strictObject({ action: z.literal('delete'), version: secretVersion }),
  z.strictObject({ action: z.literal('preview'), csv: z.string().max(250_000) }),
  z.strictObject({ action: z.literal('import'), csv: z.string().max(250_000), duplicates: z.enum(['skip', 'replace']) }),
  z.strictObject({ action: z.literal('export') }),
  z.strictObject({ action: z.literal('revoke'), site: loginOrigin }),
  z.strictObject({ action: z.literal('pending') }),
  z.strictObject({ action: z.literal('decide'), id: z.uuid(), decision: z.enum(['once', 'always', 'deny']) }),
]);

export type LoginDraft = z.input<typeof loginDraft>;
export type LoginWrite = z.input<typeof loginWrite>;
export type LoginSummary = Omit<LoginDraft, 'password'> & {
  id: string; revision: number; createdAt: string; lastUsed: string | null;
};
export type LoginApproval = { id: string; site: string; username: string; submit: boolean };
export type LoginDecision = Extract<z.infer<typeof loginManage>, { action: 'decide' }>['decision'];
export type LoginPreview = { rows: { line: number; site: string; username: string; status: 'new' | 'duplicate' | 'invalid' }[] };
export type LoginRequest = z.input<typeof loginManage>;
export type LoginResults = {
  list: { rows: LoginSummary[]; allowed: string[] }; write: { id: string };
  reveal: { password: string }; delete: undefined;
  preview: LoginPreview; import: { imported: number; skipped: number }; export: { csv: string };
  revoke: undefined; pending: LoginApproval[]; decide: undefined;
};

export const loginChannel = 'difm:logins:request';
export const loginsChanged = 'difm:logins:changed';

export type LoginsBridge = {
  request<R extends LoginRequest>(input: R): Promise<LoginResults[R['action']]>;
  subscribe(listener: () => void): () => void;
};

export type LoginBrowserFields = Pick<LoginFill, 'usernameRef' | 'passwordRef' | 'submitRef'> & { origin: string };
export type LoginCredentials = { username?: string; password?: string };
export type LoginFillResult = { status: 'filled' | 'submitted' | 'origin_mismatch' | 'unavailable' | 'human_action_required';
  reason?: string; instruction?: string };
export type LoginTarget = {
  origin: string;
  fill(credentials: LoginCredentials, signal: AbortSignal): Promise<LoginFillResult>;
};
