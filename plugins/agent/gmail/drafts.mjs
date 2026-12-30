import { decodeText, displayHeader, excerpt, gmail, header, MailError } from './gmail.mjs';
import { content, wrapLines } from './mime.mjs';

const wrapBase64 = (value) => wrapLines(Buffer.from(value, 'utf8').toString('base64'));

function encodedSubject(value) {
  if (value.length <= 65 && /^[\x20-\x7e]*$/.test(value)) return value;
  const words = [];
  let chunk = '';
  for (const character of value) {
    if (Buffer.byteLength(chunk + character) > 42) {
      words.push(chunk);
      chunk = '';
    }
    chunk += character;
  }
  if (chunk) words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${wrapBase64(word)}?=`).join('\r\n ');
}

function references(value) {
  return (value.match(/<[^<>\s\x00-\x1f\x7f]{1,240}>/g) ?? []).slice(-10);
}

function message({ from, to, cc = [], bcc = [], subject, body, thread, files = [] }) {
  if (!from || /[\x00-\x1f\x7f]/.test(from)) throw new MailError('Gmail did not provide a usable sender address.');
  const fields = [
    `From: ${from}`,
    `To: ${to.join(',\r\n ')}`,
    ...(cc.length ? [`Cc: ${cc.join(',\r\n ')}`] : []),
    ...(bcc.length ? [`Bcc: ${bcc.join(',\r\n ')}`] : []),
    `Subject: ${encodedSubject(subject)}`,
    ...(thread ? [`In-Reply-To: ${thread.parent}`, `References: ${thread.refs.join('\r\n ')}`] : []),
    'MIME-Version: 1.0',
  ];
  const wire = `${[...fields, ...content({ text: body.replace(/\r\n|\r|\n/g, '\r\n'), files })].join('\r\n')}\r\n`;
  return { raw: Buffer.from(wire).toString('base64url'), ...(thread ? { threadId: thread.id } : {}) };
}

async function parentMessage({ replyToMessageId }) {
  const parent = await gmail({ path: `messages/${encodeURIComponent(replyToMessageId)}`, query: {
    format: 'metadata', metadataHeaders: ['Message-ID', 'References', 'Subject'],
  } });
  const field = (name) => header({ payload: parent.payload, name });
  const [messageId] = references(field('Message-ID'));
  if (!messageId || !parent.threadId) throw new MailError('The selected message has no usable reply headers.');
  return { subject: displayHeader(field('Subject')), thread: { id: parent.threadId, parent: messageId,
    refs: [...references(field('References')).filter((ref) => ref !== messageId), messageId] } };
}

const draftPath = (id) => `drafts/${encodeURIComponent(id)}`;

async function draftVersion({ draftId, messageId, format }) {
  const draft = await gmail({ path: draftPath(draftId), query: { format } });
  if (draft.message?.id !== messageId) throw new MailError('This draft changed. Review the current version in Gmail before editing or sending.');
  return draft.message;
}

function reviewHeaders(payload) {
  const fields = ['from', 'to', 'cc', 'bcc', 'subject'].map((name) => [name, displayHeader(header({ payload, name }))]);
  // A review must fit the host's confirmation dialog without hiding recipients.
  if (fields.some(([, value]) => excerpt({ value, limit: 480 }).truncated)) return null;
  return Object.fromEntries(fields);
}

const noAttachments = 'No attachments';

function partSize(part) {
  return (part.body?.size ?? 0) + (part.parts ?? []).reduce((total, child) => total + partSize(child), 0);
}

function isBodyText(part) {
  return ['text/plain', 'text/html'].includes(part.mimeType) && !part.filename &&
    !/^\s*attachment/i.test(header({ payload: part, name: 'content-disposition' }));
}

// Everything the message carries besides its text: files, inline images, attached emails and any other part.
function attachmentList(part) {
  const mimeType = part?.mimeType ?? '';
  if (mimeType.startsWith('multipart/')) return (part.parts ?? []).flatMap(attachmentList);
  if (!part || isBodyText(part)) return [];
  const name = displayHeader(part.filename ?? '') || (mimeType === 'message/rfc822' ? 'Attached email' : 'Unnamed part');
  return [`${name} (${mimeType || 'unknown type'}, ${partSize(part)} bytes)`];
}

function bodyParts(part) {
  if (part?.mimeType?.startsWith('multipart/')) return (part.parts ?? []).flatMap(bodyParts);
  return part && isBodyText(part) ? [part] : [];
}

const comparable = (value) => value.replace(/\r\n|\r/g, '\n').replace(/\n+$/, '');

// The one plain-text body of a draft, or null when what a recipient reads cannot be checked: an HTML version,
// several text parts, or text Gmail did not return inline.
function plainBody(payload) {
  const [part, ...others] = bodyParts(payload);
  if (!part || others.length || part.mimeType !== 'text/plain') return null;
  if (!part.body?.data) return part.body?.size || part.body?.attachmentId ? null : '';
  const charset = /charset\s*=\s*"?([^";\s]+)/i.exec(header({ payload: part, name: 'Content-Type' }))?.[1];
  return decodeText({ bytes: Buffer.from(part.body.data, 'base64url'), charset });
}

// Null when the whole review cannot be shown: 480 per field and 3000 for the card, never shortened.
function draftReview({ payload, draftId, messageId }) {
  const headers = reviewHeaders(payload);
  if (!headers || plainBody(payload) === null) return null;
  const list = attachmentList(payload);
  if (excerpt({ value: list.join(', '), limit: 480 }).truncated) return null;
  const review = { ...headers, attachments: list.length ? list : [noAttachments] };
  return JSON.stringify({ draftId, messageId, ...review }, null, 2).length > 3_000 ? null : review;
}

async function savedDraft({ draft, body }) {
  const draftId = draft.id;
  const messageId = draft.message?.id;
  const preview = excerpt({ value: body, limit: 5200 });
  let sendReview = null;
  try {
    const current = await draftVersion({ draftId, messageId, format: 'full' });
    sendReview = draftReview({ payload: current.payload, draftId, messageId });
  } catch {
    // The mutation already succeeded. Preserve the IDs and let the user review it in Gmail.
  }
  return { draftId, messageId, threadId: draft.message?.threadId, body: preview.text,
    bodyTruncated: preview.truncated, sendReview };
}

export async function createDraft(input, files) {
  const context = input.replyToMessageId ? await parentMessage(input) : { subject: input.subject };
  if (!input.replyToMessageId && context.subject === undefined) throw new MailError('Provide a subject for a new message.');
  if (input.replyToMessageId && input.subject !== undefined && input.subject !== context.subject) {
    throw new MailError('A threaded reply uses the selected message’s subject.');
  }
  const { emailAddress: from } = await gmail({ path: 'profile' });
  const draft = await gmail({ path: 'drafts', method: 'POST', body: { message: message({ ...input, ...context, from, files }) } });
  return savedDraft({ draft, body: input.body });
}

// Rewriting replaces the whole message, so every attachment the draft holds must be among the chosen files.
function keepsEverything({ payload, files }) {
  if (payload?.mimeType === 'text/plain') return !payload.filename && !payload.body?.attachmentId;
  if (payload?.mimeType !== 'multipart/mixed' || plainBody(payload) === null) return false;
  const chosen = files.map(({ name, mime, base64 }) => `${name} (${mime}, ${Buffer.from(base64, 'base64').length} bytes)`);
  return attachmentList(payload).every((held) => {
    const index = chosen.indexOf(held);
    return index >= 0 && Boolean(chosen.splice(index, 1));
  });
}

export async function updateDraft(input, files) {
  const current = await draftVersion({ ...input, format: 'full' });
  const { payload, threadId } = current;
  if (!keepsEverything({ payload, files })) {
    throw new MailError('Edit this draft in Gmail to preserve attachments or rich formatting.');
  }
  const field = (name) => header({ payload, name });
  const [parent] = references(field('In-Reply-To'));
  const original = displayHeader(field('Subject'));
  if (parent && input.subject !== undefined && input.subject !== original) {
    throw new MailError('A threaded draft keeps its original subject.');
  }
  const thread = parent && threadId ? { id: threadId, parent, refs: [...references(field('References')).filter((ref) => ref !== parent), parent] } : undefined;
  const from = field('From') || (await gmail({ path: 'profile' })).emailAddress;
  const revised = message({ ...input, subject: input.subject ?? original, from, thread, files });
  const draft = await gmail({ path: draftPath(input.draftId), method: 'PUT', body: { message: revised } });
  return savedDraft({ draft, body: input.body });
}

function checkAttachments({ actual, approved }) {
  // A call without the list is only safe when there was nothing to show.
  if (approved === undefined && actual[0] === noAttachments && actual.length === 1) return;
  if (approved === undefined) {
    throw new MailError('This draft has attachments that the approval did not show. Pass `attachments` exactly as listed in sendReview, or send the draft from Gmail.');
  }
  if (JSON.stringify(actual) !== JSON.stringify(approved)) {
    throw new MailError('The attachments differ from the approved review. Review the draft in Gmail and send it from there.');
  }
}

async function checkReview(input) {
  const { payload } = await draftVersion({ ...input, format: 'full' });
  const text = plainBody(payload);
  if (text === null) {
    throw new MailError('The text of this draft cannot be checked against the approval (it may be formatted as HTML). Review and send it from Gmail.');
  }
  if (typeof input.body !== 'string' || comparable(input.body) !== comparable(text)) {
    throw new MailError('The message body differs from the approved review. Pass `body` exactly as saved in this draft version, or review and send it from Gmail.');
  }
  const review = draftReview({ ...input, payload });
  if (!review) throw new MailError('This draft is too large to show for approval. Review and send it from Gmail.');
  const { attachments, ...headers } = review;
  if (!headers.to || !headers.from || Object.keys(headers).some((name) => headers[name] !== input[name])) {
    throw new MailError('The sender, recipients, or subject differ from the approved review. Review the draft again.');
  }
  checkAttachments({ actual: attachments, approved: input.attachments });
}

export async function sendDraft(input) {
  await checkReview(input);
  const { raw, threadId } = await draftVersion({ ...input, format: 'raw' });
  if (typeof raw !== 'string' || !raw) throw new MailError('Gmail did not return the reviewed draft contents.');
  let sent;
  try {
    // Submit the reviewed MIME so a concurrent edit cannot substitute a different message.
    sent = await gmail({ path: 'drafts/send', method: 'POST', body: { id: input.draftId, message: { raw, threadId } } });
  } catch (error) {
    throw new MailError(`${error instanceof MailError ? `${error.message} ` : ''}Check Sent and Drafts in Gmail before retrying.`);
  }
  return { sent: true, messageId: sent.id, threadId: sent.threadId };
}
