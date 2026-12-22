import { createInbox } from './inbox.mjs';

const slackId = (value) => typeof value === 'string' && /^[A-Z][A-Z0-9]{2,31}$/u.test(value);
const userId = (value) => slackId(value) && /^[UW]/u.test(value);
const dmId = (value) => slackId(value) && value.startsWith('D');
const channelId = (value) => slackId(value) && /^[CG]/u.test(value);
const timestamp = (value) => typeof value === 'string' && /^\d{9,13}\.\d{6}$/u.test(value);

function configFor(credential) {
  try {
    const config = JSON.parse(credential);
    if (typeof config?.appToken === 'string' && /^xapp-[\w-]{15,500}$/u.test(config.appToken) &&
        typeof config.botToken === 'string' && /^xoxb-[\w-]{15,500}$/u.test(config.botToken) &&
        Array.isArray(config.channelIds) && config.channelIds.length <= 32 && config.channelIds.every(channelId)) return config;
  } catch {}
  throw new Error('Enter Slack Socket Mode credentials and an array of channel IDs.');
}

async function request({ method, token, signal, body = {} }) {
  const response = await fetch(`https://slack.com/api/${method}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return { status: response.status };
  }
  return { status: response.status, data: await response.json() };
}

async function accountFor(config, signal) {
  const { data } = await request({ method: 'auth.test', token: config.botToken, signal });
  if (data?.ok !== true || !userId(data.user_id) || !slackId(data.bot_id) ||
      !slackId(data.team_id) || !data.team_id.startsWith('T')) throw new Error('Slack did not verify the bot.');
  return { id: data.user_id, team: data.team_id,
    label: typeof data.user === 'string' && /^[\w .-]{1,80}$/u.test(data.user) ? data.user : data.user_id };
}

async function socketUrl(config, signal) {
  const { data } = await request({ method: 'apps.connections.open', token: config.appToken, signal });
  if (data?.ok !== true || typeof data.url !== 'string') throw new Error('Slack Socket Mode is unavailable.');
  const url = new URL(data.url);
  if (url.protocol !== 'wss:' || !url.hostname.endsWith('.slack.com') ||
      url.username || url.password || url.port || url.hash) throw new Error('Slack returned an invalid Socket Mode URL.');
  return url.href;
}

export async function inspect({ credential }, signal) {
  const config = configFor(credential);
  try {
    const { id, label } = await accountFor(config, signal);
    await socketUrl(config, signal);
    return { id, label };
  } catch {
    throw new Error('Could not verify the Slack bot and Socket Mode app.');
  }
}

function messageFrom(payload, account, config) {
  const event = payload?.event;
  if (payload?.team_id !== account.team || !Array.isArray(payload.authorizations) ||
      !payload.authorizations.some((auth) => auth?.user_id === account.id && auth.is_bot === true) ||
      event?.type !== 'message' || event.subtype || event.bot_id || event.app_id ||
      !userId(event.user) || event.user === account.id || !timestamp(event.ts) ||
      typeof event.text !== 'string' || !event.text.trim() || event.text.length > 512) return;
  const dm = dmId(event.channel) && event.channel_type === 'im';
  if (!dm && (!config.channelIds.includes(event.channel) || !['channel', 'group'].includes(event.channel_type))) return;
  const parent = timestamp(event.thread_ts) ? event.thread_ts : undefined;
  return { userId: event.user, chatId: event.channel, text: event.text,
    ...(parent ? { replyTo: { userId: account.id, messageId: parent } } : {}),
    event: { id: `${event.channel}:${event.ts}`, at: Math.floor(Number(event.ts) * 1000), context: parent ?? event.ts } };
}

function socketInbox(config) {
  const inbox = createInbox();
  const lifetime = new AbortController();
  let ready = false;
  let socket;
  let reconnect;
  let delay = 1_000;

  function retry() {
    if (lifetime.signal.aborted) return;
    reconnect = setTimeout(() => void connect(), delay);
    delay = Math.min(delay * 2, 30_000);
  }

  async function connect() {
    try {
      const account = await accountFor(config, lifetime.signal);
      const url = await socketUrl(config, lifetime.signal);
      lifetime.signal.throwIfAborted();
      const ws = new WebSocket(url);
      socket = ws;
      const timeout = setTimeout(() => ws.close(), 12_000);
      ws.addEventListener('close', () => {
        clearTimeout(timeout);
        ready = false;
        retry();
      }, { once: true });
      ws.addEventListener('error', () => ws.close(), { once: true });
      ws.addEventListener('message', ({ data }) => {
        if (typeof data !== 'string' || data.length > 1_000_000 || lifetime.signal.aborted) return;
        let frame;
        try { frame = JSON.parse(data); } catch { return; }
        if (frame?.type === 'hello') {
          clearTimeout(timeout);
          ready = true;
          delay = 1_000;
        }
        if (frame?.type === 'disconnect') ws.close();
        if (frame?.type === 'events_api') {
          const message = messageFrom(frame.payload, account, config);
          if (message) inbox.push(message);
        }
        if (typeof frame?.envelope_id === 'string' && frame.envelope_id.length <= 128 && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ envelope_id: frame.envelope_id }));
        }
      });
    } catch { retry(); }
  }

  void connect();
  return {
    receive: (cursor) => ({ updates: inbox.read(cursor), problem: !ready }),
    close() {
      lifetime.abort();
      clearTimeout(reconnect);
      socket?.close();
    },
  };
}

let listener;
export function receive({ credential, cursor }) {
  listener ??= socketInbox(configFor(credential));
  return listener.receive(cursor);
}

export function close() { listener?.close(); }

const rejected = new Set(['invalid_auth', 'account_inactive', 'token_revoked', 'not_authed', 'missing_scope',
  'channel_not_found', 'not_in_channel', 'is_archived', 'msg_too_long', 'no_text', 'restricted_action', 'thread_not_found']);

export async function deliver({ credential, peer, text, context }, signal) {
  let config;
  try { config = configFor(credential); } catch { return { kind: 'permanent-failure' }; }
  if (!userId(peer?.userId) || (!dmId(peer.chatId) && !config.channelIds.includes(peer.chatId)) ||
      typeof text !== 'string' || !text.trim() || text.length > 1800 ||
      (context !== undefined && !timestamp(context))) return { kind: 'permanent-failure' };
  let failure = '';
  try {
    const { status, data } = await request({ method: 'chat.postMessage', token: config.botToken, signal, body: {
      channel: peer.chatId, text, thread_ts: context, mrkdwn: false, unfurl_links: false, unfurl_media: false,
    } });
    if (status === 429 || data?.error === 'ratelimited') return { kind: 'confirmed-no-effect' };
    if ([400, 401, 403, 404].includes(status) || rejected.has(data?.error)) return { kind: 'permanent-failure' };
    if (data?.ok === true && data.channel === peer.chatId && timestamp(data.ts)) {
      return { kind: 'delivered', messageId: data.ts, confirmation: 'accepted' };
    }
  } catch (error) { failure = error instanceof Error ? error.name : 'Error'; }
  // The app records a thrown send and reports it as uncertain. Only the error's class leaves the plugin.
  if (failure) throw new Error(`Slack send got no usable answer (${failure}).`);
  return { kind: 'uncertain' };
}
