import { createInbox } from './inbox.mjs';

const phone = (value) => typeof value === 'string' && /^\+[1-9]\d{6,14}$/u.test(value);
const aci = (value) => typeof value === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(value);
const timestamp = (value) => Number.isSafeInteger(value) && value > 0;
const loopback = new Set(['127.0.0.1', '[::1]', 'localhost']);

function configFor(credential) {
  try {
    const config = JSON.parse(credential);
    const url = new URL(config.baseUrl);
    const safeUrl = url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname));
    if (safeUrl && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' &&
        (phone(config.number) || aci(config.number)) &&
        (config.bearerToken === undefined || (typeof config.bearerToken === 'string' &&
          /^[\w.~+\/=-]{1,2048}$/u.test(config.bearerToken)))) {
      return { origin: url.origin, number: config.number.toLowerCase(), bearerToken: config.bearerToken };
    }
  } catch {}
  throw new Error('Enter a Signal REST origin and the linked account identifier.');
}

async function request({ config, path, signal, body }) {
  const response = await fetch(config.origin + path, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    headers: { ...(config.bearerToken ? { authorization: `Bearer ${config.bearerToken}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return { status: response.status };
  }
  return { status: response.status, data: await response.json() };
}

async function accountFor(config, signal) {
  const { data } = await request({ config, path: '/v1/accounts', signal });
  const account = Array.isArray(data) && data.find((item) => item?.number === config.number ||
    (aci(item?.aci) && item.aci.toLowerCase() === config.number));
  if (!account) throw new Error('The Signal account is unavailable.');
  const id = aci(account.aci) ? account.aci.toLowerCase() : config.number;
  return { id, label: phone(account.number) ? account.number : id };
}

export async function inspect({ credential }, signal) {
  const config = configFor(credential);
  try {
    const { data } = await request({ config, path: '/v1/about', signal });
    if (['normal', 'native'].includes(data?.mode)) return await accountFor(config, signal);
  } catch {}
  throw new Error('Could not verify a linked Signal account in normal or native mode.');
}

function messageFrom(entry, account) {
  const envelope = entry?.envelope;
  const data = envelope?.dataMessage;
  const sender = aci(envelope?.sourceUuid) ? envelope.sourceUuid.toLowerCase() : envelope?.sourceNumber;
  if ((!aci(sender) && !phone(sender)) || sender === account.id || envelope.sourceNumber === account.label ||
      data?.groupInfo || data?.groupV2 || !timestamp(data?.timestamp) || typeof data.message !== 'string' ||
      !data.message.trim() || data.message.length > 512) return;
  const quote = data.quote;
  const quoteAuthor = aci(quote?.authorUuid) ? quote.authorUuid.toLowerCase() : (quote?.authorNumber ?? quote?.author);
  const replyTo = timestamp(quote?.id) && [account.id, account.label].includes(quoteAuthor)
    ? { messageId: String(quote.id), userId: account.id } : undefined;
  return { chatId: sender, userId: sender, text: data.message, ...(replyTo ? { replyTo } : {}),
    event: { id: `${sender}:${data.timestamp}`, at: data.timestamp } };
}

const inbox = createInbox();
let account;
let nextPoll = 0;
let problem = false;

export async function receive({ credential, cursor }, signal) {
  const buffered = inbox.read(cursor);
  if (buffered.length || Date.now() < nextPoll) return { updates: buffered, problem };
  const config = configFor(credential);
  try {
    account ??= await accountFor(config, signal);
    const options = 'timeout=1&max_messages=8&ignore_attachments=true&ignore_stories=true&ignore_avatars=true&ignore_stickers=true';
    const { data } = await request({ config, path: `/v1/receive/${encodeURIComponent(config.number)}?${options}`, signal });
    if (!Array.isArray(data) || data.length > 8) throw new Error('Invalid Signal response.');
    for (const entry of data) {
      const message = messageFrom(entry, account);
      if (message) inbox.push(message);
    }
    problem = false;
  } catch {
    account = undefined;
    problem = true;
  } finally {
    nextPoll = Date.now() + (problem ? 8_000 : 2_000);
  }
  return { updates: inbox.read(cursor), problem };
}

export async function deliver({ credential, peer, text }, signal) {
  let config;
  try { config = configFor(credential); } catch { return { kind: 'permanent-failure' }; }
  if ((!phone(peer?.chatId) && !aci(peer?.chatId)) || peer.userId !== peer.chatId ||
      typeof text !== 'string' || !text.trim() || text.length > 1800) return { kind: 'permanent-failure' };
  let failure = '';
  try {
    const { status, data } = await request({ config, path: '/v2/send', signal, body: {
      number: config.number, recipients: [peer.chatId], message: text, text_mode: 'normal', notify_self: false,
    } });
    if (status === 429) return { kind: 'confirmed-no-effect' };
    if ([401, 403, 404].includes(status)) return { kind: 'permanent-failure' };
    const receipt = Array.isArray(data) && data.length === 1 ? data[0] : data;
    if (status === 201 && typeof receipt?.timestamp === 'string' && /^[1-9]\d{8,15}$/u.test(receipt.timestamp)) {
      return { kind: 'delivered', messageId: receipt.timestamp, confirmation: 'accepted' };
    }
  } catch (error) { failure = error instanceof Error ? error.name : 'Error'; }
  // The app records a thrown send and reports it as uncertain. Only the error's class leaves the plugin.
  if (failure) throw new Error(`Signal send got no usable answer (${failure}).`);
  return { kind: 'uncertain' };
}
