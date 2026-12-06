import type { z } from 'zod';
import type { MailAccount, MailSummary, MailMessage, triageRefresh } from '../../../apps/desktop/src/contracts/inbox-triage.ts';
import type { bindQueue } from './workflow.mjs';

type Provider = MailAccount['provider'];
type GmailInput = { token: string; signal: AbortSignal };
export type GmailMailbox = {
  gmailAccount: (input: GmailInput) => Promise<string>;
  listInbox: (input: GmailInput & { limit: number }) => Promise<MailSummary[]>;
  readInboxMessage: (input: GmailInput & { messageId: string }) => Promise<MailMessage>;
};
type ImapConfig = { account: MailAccount; imap: unknown };
export type ImapMailbox = {
  imapAccounts: (credential: string) => ImapConfig[];
  listImap: (config: ImapConfig, signal: AbortSignal, limit: number) => Promise<MailSummary[]>;
  readImap: (config: ImapConfig, messageId: string, signal: AbortSignal) => Promise<MailMessage>;
  scanImap: (config: ImapConfig, signal: AbortSignal, limit: number, alreadyStaged: (id: string) => boolean) =>
    Promise<{ mails: MailMessage[]; existing: number; failed: number }>;
};
export type MailFixture = { provider: Provider; label: string; messages: MailMessage[] }[];

export function bindMailboxes(input: {
  gmail: GmailMailbox; imap: ImapMailbox;
  gmailToken: () => Promise<string | undefined>; imapCredential: () => Promise<string | undefined>;
  providerEnabled: (provider: Provider) => boolean; fixture?: MailFixture;
}): {
  accounts: (signal: AbortSignal) => Promise<{ accounts: MailAccount[]; setupNeeded: Provider[] }>;
  list: (input: { accountId: string }, signal: AbortSignal) => Promise<{ account: MailAccount; messages: MailSummary[] }>;
  message: (input: { accountId: string; messageId: string }, signal: AbortSignal) => Promise<{ account: MailAccount; message: MailMessage }>;
};

export function bindRefresh(input: {
  mailboxes: ReturnType<typeof bindMailboxes>; queue: ReturnType<typeof bindQueue>; ready: () => Promise<void>;
}): (signal: AbortSignal, actor: 'user' | 'agent') => Promise<z.output<typeof triageRefresh>>;
