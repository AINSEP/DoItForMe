import { randomUUID } from 'node:crypto';
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { createInbox } from './inbox.mjs';
import { address, hostname, incoming, replyHeaders } from './mail-message.mjs';

const tls = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
const maxBytes = 128 * 1024;
const inbox = createInbox();
let checkpoint;
let nextPoll = 0;
let problem = false;

function characters(value, max) {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
}

function serverFor(value, defaultPort) {
  if (!hostname(value?.host) || !characters(value?.user, 254) || !characters(value?.password, 512) ||
      (value.port !== undefined && (!Number.isInteger(value.port) || value.port < 1 || value.port > 65535))) {
    throw new Error('Invalid mail server credentials.');
  }
  return { host: value.host, port: value.port ?? defaultPort, auth: { user: value.user, pass: value.password }, tls };
}

function configFor(credential) {
  try {
    const value = JSON.parse(credential);
    const account = address(value?.address);
    const { smtp, authservId } = value;
    if (account && hostname(authservId) && ['tls', 'starttls'].includes(smtp?.security)) {
      const secure = smtp.security === 'tls';
      return { address: account, authservId: authservId.toLowerCase(), imap: serverFor(value.imap, 993),
        smtp: { ...serverFor(smtp, secure ? 465 : 587), secure, requireTLS: !secure } };
    }
  } catch {}
  throw new Error('Enter an email address, IMAP and SMTP credentials, and the trusted Authentication-Results server ID.');
}

async function withInbox(config, signal, work) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  deadline.throwIfAborted();
  const client = new ImapFlow({ ...config.imap, secure: true, logger: false, disableAutoIdle: true,
    connectionTimeout: 6_000, greetingTimeout: 5_000, socketTimeout: 10_000 });
  client.on('error', () => {});
  const cancel = () => client.close();
  deadline.addEventListener('abort', cancel, { once: true });
  try {
    await client.connect();
    deadline.throwIfAborted();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try { return await work(client, deadline); }
    finally { lock.release(); }
  } finally {
    deadline.removeEventListener('abort', cancel);
    client.close();
  }
}

function smtpTransport(config) {
  return nodemailer.createTransport({
    ...config.smtp, connectionTimeout: 6_000, greetingTimeout: 5_000, socketTimeout: 10_000,
    disableFileAccess: true, disableUrlAccess: true, logger: false,
  });
}

export async function inspect({ credential }, signal) {
  const config = configFor(credential);
  const transport = smtpTransport(config);
  try {
    await Promise.all([withInbox(config, signal, () => undefined), transport.verify()]);
    signal.throwIfAborted();
    return { id: config.address, label: config.address };
  } catch {
    throw new Error('Could not verify the IMAP inbox and SMTP login.');
  } finally {
    transport.close();
  }
}

async function readRecent(client, config, signal) {
  const box = client.mailbox;
  if (!box || !Number.isSafeInteger(box.uidNext)) throw new Error('IMAP did not return an inbox cursor.');
  const validity = box.uidValidity.toString();
  const last = box.uidNext - 1;
  const first = checkpoint?.validity === validity ? checkpoint.uid + 1 : 1;
  if (first > last) return;

  // IMAP SINCE has day granularity. Check the exact IMAP delivery time before admission.
  const since = new Date(Date.now() - 24 * 60 * 60_000);
  const hits = await client.search({ uid: `${first}:${last}`, since }, { uid: true });
  if (!Array.isArray(hits)) throw new Error('Could not search the IMAP inbox.');
  const uids = hits.filter((uid) => Number.isSafeInteger(uid) && uid >= first && uid <= last)
    .sort((a, b) => a - b).slice(-64);
  const batch = uids.slice(0, 8);
  const messages = [];
  if (batch.length) {
    for await (const item of client.fetch(batch, {
      uid: true, size: true, internalDate: true, source: { start: 0, maxLength: maxBytes },
    }, { uid: true })) {
      signal.throwIfAborted();
      if (!item.source || !Number.isSafeInteger(item.size) || item.size > maxBytes || item.source.length !== item.size) continue;
      try {
        const message = await incoming(item, config);
        if (message) messages.push(message);
      } catch { /* Malformed MIME must not block later mail. */ }
    }
  }
  signal.throwIfAborted();
  for (const message of messages) inbox.push(message);
  checkpoint = { validity, uid: uids.length > batch.length ? batch[batch.length - 1] : last };
}

export async function receive({ credential, cursor }, signal) {
  const buffered = inbox.read(cursor);
  if (buffered.length || Date.now() < nextPoll) return { updates: buffered, problem };
  const config = configFor(credential);
  try {
    await withInbox(config, signal, (client, deadline) => readRecent(client, config, deadline));
    problem = false;
  } catch {
    problem = true;
  } finally {
    nextPoll = Date.now() + 5_000;
  }
  return { updates: inbox.read(cursor), problem };
}

function smtpFailure(error) {
  const status = error?.responseCode;
  if (Number.isInteger(status) && status >= 400 && status < 500) return { kind: 'confirmed-no-effect' };
  if ((Number.isInteger(status) && status >= 500 && status < 600) ||
      ['EAUTH', 'EENVELOPE', 'ETLS'].includes(error?.code)) return { kind: 'permanent-failure' };
  return { kind: 'uncertain' };
}

export async function deliver({ credential, peer, text, context }, signal) {
  let config, thread;
  try {
    config = configFor(credential);
    thread = context === undefined ? { subject: 'Do It For Me message' } : replyHeaders(context);
  } catch { return { kind: 'permanent-failure' }; }
  const to = address(peer?.chatId);
  if (!to || to !== peer.userId || to === config.address ||
      typeof text !== 'string' || !text.trim() || text.length > 1800) return { kind: 'permanent-failure' };
  const transport = smtpTransport(config);
  const id = `<${randomUUID()}@difm.local>`;
  try {
    const result = await transport.sendMail({
      from: { name: 'Do It For Me', address: config.address }, to: { address: to }, envelope: { from: config.address, to: [to] },
      messageId: id, text, ...thread, headers: { 'Auto-Submitted': context ? 'auto-replied' : 'auto-generated' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(18_000)]),
    });
    if (result.accepted?.length === 1 && result.messageId === id) {
      return { kind: 'delivered', messageId: id, confirmation: 'accepted' };
    }
  } catch (error) {
    return smtpFailure(error);
  } finally {
    transport.close();
  }
  return { kind: 'uncertain' };
}
