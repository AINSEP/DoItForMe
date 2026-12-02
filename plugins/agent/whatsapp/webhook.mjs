import { createHmac, timingSafeEqual } from 'node:crypto';
import { mediaId, messageId, readCredential, recipientId } from './whatsapp.mjs';

function verifyCallback({ query, verifyToken }) {
  const params = new URLSearchParams(query);
  const challenge = params.get('hub.challenge');
  const actual = Buffer.from(params.get('hub.verify_token') ?? '');
  const expected = Buffer.from(verifyToken);
  if (params.get('hub.mode') !== 'subscribe' || !/^\d{1,64}$/u.test(challenge ?? '') ||
      actual.length !== expected.length || !timingSafeEqual(actual, expected)) return { status: 403 };
  return { status: 200, body: challenge };
}

function inbound(message, phoneNumberId) {
  const { id, from, timestamp, text, audio, context, type } = message ?? {};
  const at = typeof timestamp === 'string' && /^\d{10}$/u.test(timestamp) ? Number(timestamp) * 1000 : 0;
  if (typeof id !== 'string' || !messageId.test(id) || typeof from !== 'string' ||
      !recipientId.test(from) || !at || context?.forwarded || context?.frequently_forwarded || message.group_id || context?.group_id) return;
  const peer = { id, at, chatId: from, userId: from };
  if (type === 'audio' && typeof audio?.id === 'string' && mediaId.test(audio.id)) {
    return { ...peer, text: '', voice: { id: audio.id, at } };
  }
  if (type !== 'text' || typeof text?.body !== 'string' || !text.body.trim() || text.body.length > 512) return;
  const replyTo = typeof context?.id === 'string' && messageId.test(context.id)
    ? { messageId: context.id, userId: phoneNumberId } : undefined;
  return { ...peer, text: text.body, replyTo };
}

function receipt(status) {
  const { id, status: state, recipient_id: recipient, timestamp } = status ?? {};
  if (typeof id !== 'string' || !messageId.test(id) || typeof recipient !== 'string' || !recipientId.test(recipient) ||
      !['sent', 'delivered', 'read', 'failed'].includes(state) || typeof timestamp !== 'string' || !/^\d{10}$/u.test(timestamp)) return;
  return { messageId: id, chatId: recipient, state, at: Number(timestamp) * 1000 };
}

const items = (value) => Array.isArray(value) ? value : [];

export function webhook({ credential, request }) {
  const { phoneNumberId, verifyToken, appSecret } = readCredential(credential);
  if (request.method === 'GET') return verifyCallback({ query: request.query, verifyToken });
  if (request.method !== 'POST' || !/^sha256=[a-f\d]{64}$/u.test(request.signature ?? '')) return { status: 403 };
  const bytes = Buffer.from(request.body, 'base64');
  const digest = createHmac('sha256', appSecret).update(bytes).digest();
  if (!timingSafeEqual(digest, Buffer.from(request.signature.slice(7), 'hex'))) return { status: 403 };
  let payload;
  try { payload = JSON.parse(bytes.toString('utf8')); }
  catch { return { status: 400 }; }
  const messages = [];
  const receipts = [];
  if (payload?.object === 'whatsapp_business_account') {
    for (const entry of items(payload.entry)) {
      for (const change of items(entry?.changes)) {
        const value = change?.value;
        if (change?.field !== 'messages' || value?.messaging_product !== 'whatsapp' ||
            value.metadata?.phone_number_id !== phoneNumberId) continue;
        for (const raw of items(value.messages)) {
          const message = inbound(raw, phoneNumberId);
          if (message) messages.push(message);
        }
        for (const raw of items(value.statuses)) {
          const status = receipt(raw);
          if (status) receipts.push(status);
        }
      }
    }
  }
  if (messages.length > 50 || receipts.length > 100) return { status: 413 };
  return { status: 200, messages, receipts };
}
