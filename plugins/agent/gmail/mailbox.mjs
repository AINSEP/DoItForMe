import { decodeText, displayHeader, excerpt, gmail, header, MailError } from './gmail.mjs';

function summary(message) {
  const field = (name) => excerpt({ value: displayHeader(header({ payload: message.payload, name })), limit: 200 }).text;
  return { messageId: message.id, threadId: message.threadId, subject: field('Subject'), from: field('From'),
    date: field('Date'), unread: message.labelIds?.includes('UNREAD') ?? false,
    snippet: excerpt({ value: message.snippet ?? '', limit: 240 }).text };
}

export async function listMessages({ query, limit = 8, pageToken, unread = false }) {
  const page = await gmail({ path: 'messages', query: {
    q: query, maxResults: limit, pageToken, labelIds: unread ? ['INBOX', 'UNREAD'] : undefined,
  } });
  const messages = await Promise.all((page.messages ?? []).map(({ id }) => gmail({ path: `messages/${encodeURIComponent(id)}`,
    query: { format: 'metadata', metadataHeaders: ['Subject', 'From', 'Date'] } }).then(summary)));
  return { messages, nextPageToken: page.nextPageToken ?? null };
}

function plainPart(payload) {
  if (!payload || payload.filename || /^attachment\b/i.test(header({ payload, name: 'Content-Disposition' }))) return undefined;
  if (payload.mimeType === 'text/plain' && payload.body?.data) return payload;
  if (!payload.mimeType?.startsWith('multipart/')) return undefined;
  for (const part of payload.parts ?? []) {
    const plain = plainPart(part);
    if (plain) return plain;
  }
}

function messageBody(message) {
  const part = plainPart(message.payload);
  if (!part) return { ...excerpt({ value: message.snippet ?? '', limit: 1800 }), source: 'snippet' };
  const contentType = header({ payload: part, name: 'Content-Type' });
  const charset = /charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const bytes = Buffer.from(part.body.data, 'base64url');
  const text = decodeText({ bytes, charset: charset?.[1] ?? charset?.[2] });
  return { ...excerpt({ value: text, limit: 1800 }), source: 'plain' };
}

function threadMessage(message) {
  const { snippet: _snippet, ...row } = summary(message);
  const body = messageBody(message);
  const field = (name) => excerpt({ value: displayHeader(header({ payload: message.payload, name })), limit: 300 }).text;
  const to = field('To');
  const cc = field('Cc');
  const replyTo = field('Reply-To');
  return { ...row, to, cc, replyTo, body: body.text, bodySource: body.source, bodyTruncated: body.truncated };
}

export async function readThread({ threadId, beforeMessageId, limit = 4 }) {
  const thread = await gmail({ path: `threads/${encodeURIComponent(threadId)}`, query: { format: 'full' } });
  const messages = (thread.messages ?? []).slice().sort((a, b) => Number(a.internalDate) - Number(b.internalDate));
  const end = beforeMessageId ? messages.findIndex(({ id }) => id === beforeMessageId) : messages.length;
  if (end < 0) throw new MailError('The message cursor is no longer in this thread. Read the latest page again.');
  const start = Math.max(0, end - limit);
  return { threadId: thread.id, totalMessages: messages.length, messages: messages.slice(start, end).map(threadMessage),
    nextBeforeMessageId: start > 0 ? messages[start].id : null };
}
