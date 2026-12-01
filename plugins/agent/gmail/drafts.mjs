import { displayHeader, excerpt, gmail, header, MailError } from './gmail.mjs';

const wrapBase64 = (value) => Buffer.from(value, 'utf8').toString('base64').match(/.{1,76}/g)?.join('\r\n') ?? '';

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

function message({ from, to, cc = [], bcc = [], subject, body, thread }) {
  if (!from || /[\x00-\x1f\x7f]/.test(from)) throw new MailError('Gmail did not provide a usable sender address.');
  const fields = [
    `From: ${from}`,
    `To: ${to.join(',\r\n ')}`,
    ...(cc.length ? [`Cc: ${cc.join(',\r\n ')}`] : []),
    ...(bcc.length ? [`Bcc: ${bcc.join(',\r\n ')}`] : []),
    `Subject: ${encodedSubject(subject)}`,
    ...(thread ? [`In-Reply-To: ${thread.parent}`, `References: ${thread.refs.join('\r\n ')}`] : []),
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64',
  ];
  const wire = `${fields.join('\r\n')}\r\n\r\n${wrapBase64(body.replace(/\r\n|\r|\n/g, '\r\n'))}\r\n`;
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

async function savedDraft({ draft, body }) {
  const draftId = draft.id;
  const messageId = draft.message?.id;
  const preview = excerpt({ value: body, limit: 5200 });
  let sendReview = null;
  try {
    const current = await draftVersion({ draftId, messageId, format: 'metadata' });
    sendReview = reviewHeaders(current.payload);
  } catch {
    // The mutation already succeeded. Preserve the IDs and let the user review it in Gmail.
  }
  return { draftId, messageId, threadId: draft.message?.threadId, body: preview.text,
    bodyTruncated: preview.truncated, sendReview };
}

export async function createDraft(input) {
  const context = input.replyToMessageId ? await parentMessage(input) : { subject: input.subject };
  if (!input.replyToMessageId && context.subject === undefined) throw new MailError('Provide a subject for a new message.');
  if (input.replyToMessageId && input.subject !== undefined && input.subject !== context.subject) {
    throw new MailError('A threaded reply uses the selected message’s subject.');
  }
  const { emailAddress: from } = await gmail({ path: 'profile' });
  const draft = await gmail({ path: 'drafts', method: 'POST', body: { message: message({ ...input, ...context, from }) } });
  return savedDraft({ draft, body: input.body });
}

export async function updateDraft(input) {
  const current = await draftVersion({ ...input, format: 'full' });
  const { payload, threadId } = current;
  if (payload?.mimeType !== 'text/plain' || payload.filename || payload.body?.attachmentId) {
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
  const revised = message({ ...input, subject: input.subject ?? original, from, thread });
  const draft = await gmail({ path: draftPath(input.draftId), method: 'PUT', body: { message: revised } });
  return savedDraft({ draft, body: input.body });
}

export async function sendDraft(input) {
  const metadata = await draftVersion({ ...input, format: 'metadata' });
  const review = reviewHeaders(metadata.payload);
  if (!review?.to || !review.from || Object.keys(review).some((name) => review[name] !== input[name])) {
    throw new MailError('The sender, recipients, or subject differ from the approved review. Review the draft again.');
  }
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
