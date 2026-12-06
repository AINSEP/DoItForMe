import { createHash } from 'node:crypto';
import { address, htmlExcerpt } from '../email/mail-message.mjs';
import { serverFor, withInbox } from '../email/transport.mjs';

const days = 3 * 24 * 60 * 60_000;
const bodyLimit = 2400;

export function imapAccounts(credential) {
  try {
    const values = JSON.parse(credential);
    if (!Array.isArray(values) || !values.length || values.length > 8) throw new Error();
    const all = values.map((value) => {
      const imap = serverFor(value, 993);
      const id = 'imap-' + createHash('sha256').update(JSON.stringify([imap.host.toLowerCase(), imap.port, imap.auth.user])).digest('hex');
      return { account: { id, provider: 'imap', label: `${imap.auth.user} · ${imap.host}` }, imap };
    });
    return [...new Map(all.map((item) => [item.account.id, item])).values()];
  } catch {
    throw new Error('Check the IMAP account settings in Secrets.');
  }
}

function mailboxValidity(client) {
  if (!client.mailbox?.uidValidity) throw new Error('IMAP did not return an inbox identifier.');
  return client.mailbox.uidValidity.toString();
}

function describeMessage(item, validity) {
  const { envelope, flags, internalDate, uid } = item;
  if (!uid || !internalDate) return;
  const date = new Date(internalDate);
  if (!Number.isFinite(date.getTime())) return;
  const sender = envelope?.from?.[0];
  const from = [sender?.name, address(sender?.address)].filter(Boolean).join(' · ').slice(0, 300);
  return {
    messageId: `${validity}:${uid}`, subject: (envelope?.subject ?? '').slice(0, 240), from, receivedAt: date.toISOString(),
    unread: flags ? !flags.has('\\Seen') : false,
    newsletter: Boolean(item.headers?.toString('latin1').match(/^list-(?:id|unsubscribe):/imu)),
  };
}

const summaryFields = { envelope: true, uid: true, flags: true, internalDate: true, headers: ['List-Id', 'List-Unsubscribe'] };

async function recent(client, limit) {
  const validity = mailboxValidity(client);
  const since = new Date(Date.now() - days);
  // IMAP SINCE has day granularity. Inspect delivery timestamps before showing results.
  const hits = await client.search({ since }, { uid: true });
  if (!Array.isArray(hits)) throw new Error('Could not list the IMAP inbox.');
  const uids = hits.sort((a, b) => b - a).slice(0, limit);
  if (!uids.length) return [];
  const items = await client.fetchAll(uids, summaryFields, { uid: true });
  return items.map((item) => describeMessage(item, validity))
    .filter((item) => item && Date.parse(item.receivedAt) >= since.getTime())
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export function listImap(config, signal, limit) {
  return withInbox(config, signal, (client) => recent(client, limit));
}

function textPart(node, type, nested = false) {
  if (!node || node.disposition === 'attachment' || node.dispositionParameters?.filename || node.parameters?.name) return;
  if (node.type === type) return node.part ?? (nested ? undefined : '1');
  if (node.type?.startsWith('multipart/')) {
    for (const child of node.childNodes ?? []) {
      const part = textPart(child, type, true);
      if (part) return part;
    }
  }
}

async function readMessage(client, messageId, deadline) {
  const match = /^(\d{1,20}):([1-9]\d{0,9})$/u.exec(messageId);
  if (!match || Number(match[2]) > 4_294_967_295) throw new Error('Invalid IMAP message identifier.');
  if (match[1] !== mailboxValidity(client)) throw new Error('The IMAP inbox changed.');
  const item = await client.fetchOne(match[2], { ...summaryFields, bodyStructure: true }, { uid: true });
  const summary = item && describeMessage(item, match[1]);
  if (!summary || summary.messageId !== messageId) throw new Error('The IMAP message is no longer in the inbox.');
  const plain = textPart(item.bodyStructure, 'text/plain');
  const part = plain ?? textPart(item.bodyStructure, 'text/html');
  if (!part) return { ...summary, body: '', bodyTruncated: false };
  const inputLimit = plain ? bodyLimit : bodyLimit * 4;
  const { content } = await client.download(match[2], part, { uid: true, maxBytes: inputLimit + 1 });
  if (!content) return { ...summary, body: '', bodyTruncated: false };
  const chunks = [];
  for await (const chunk of content) {
    deadline.throwIfAborted();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const sample = bytes.subarray(0, inputLimit);
  const text = plain ? sample.toString('utf8') : await htmlExcerpt(sample);
  return { ...summary, body: text.slice(0, bodyLimit), bodyTruncated: bytes.length > inputLimit || text.length > bodyLimit };
}

export function readImap(config, messageId, signal) {
  return withInbox(config, signal, (client, deadline) => readMessage(client, messageId, deadline));
}

export function scanImap(config, signal, limit, alreadyStaged) {
  return withInbox(config, signal, async (client, deadline) => {
    const messages = await recent(client, limit);
    const batch = { mails: [], existing: 0, failed: 0 };
    for (const { messageId } of messages) {
      if (alreadyStaged(messageId)) { batch.existing++; continue; }
      try { batch.mails.push(await readMessage(client, messageId, deadline)); }
      catch { batch.failed++; }
    }
    return batch;
  });
}
