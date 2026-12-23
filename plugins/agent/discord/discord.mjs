import { createInbox } from './inbox.mjs';

const snowflake = (value) => typeof value === 'string' && /^[1-9]\d{16,19}$/u.test(value);
const gateway = 'wss://gateway.discord.gg';
const discordEpoch = 1420070400000n;

function configFor(credential) {
  try {
    const config = JSON.parse(credential);
    if (typeof config?.botToken === 'string' && /^[\w-]+\.[\w-]+\.[\w-]+$/u.test(config.botToken) &&
        config.botToken.length <= 256 && Array.isArray(config.channelIds) &&
        config.channelIds.length <= 32 && config.channelIds.every(snowflake)) return config;
  } catch {}
  throw new Error('Enter a Discord bot token and an array of channel IDs.');
}

async function request({ config, path, body, signal }) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    headers: { authorization: `Bot ${config.botToken}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    await response.body?.cancel();
    return { status: response.status };
  }
  return { status: response.status, data: await response.json() };
}

export async function inspect({ credential }, signal) {
  const config = configFor(credential);
  try {
    const { data } = await request({ config, path: '/users/@me', signal });
    if (data?.bot === true && snowflake(data.id) && typeof data.username === 'string' &&
        data.username.length > 0 && data.username.length <= 80) return { id: data.id, label: data.username };
  } catch {}
  throw new Error('Discord did not verify the bot.');
}

function messageFrom(data, config) {
  if (!snowflake(data?.id) || !snowflake(data.channel_id) || !snowflake(data.author?.id) ||
      data.author.bot === true || data.author.system === true || data.webhook_id ||
      ![0, 19].includes(data.type) || typeof data.content !== 'string' ||
      !data.content.trim() || data.content.length > 512) return;
  if (data.guild_id && !config.channelIds.includes(data.channel_id)) return;
  const chatId = data.guild_id ? data.channel_id : `dm:${data.channel_id}`;
  const reference = data.referenced_message;
  const replyTo = snowflake(reference?.id) && snowflake(reference.author?.id) && reference.channel_id === data.channel_id
    ? { messageId: reference.id, userId: reference.author.id } : undefined;
  return { chatId, userId: data.author.id, text: data.content, ...(replyTo ? { replyTo } : {}),
    event: { id: data.id, at: Number((BigInt(data.id) >> 22n) + discordEpoch), context: data.id } };
}

function resumeGateway(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'wss:' && (url.hostname === 'gateway.discord.gg' || url.hostname.endsWith('.discord.gg')) &&
        !url.username && !url.password && !url.port && !url.search && !url.hash) return url.origin;
  } catch {}
  return gateway;
}

const fatalClose = new Set([4004, 4010, 4011, 4012, 4013, 4014]);
const resetClose = new Set([4007, 4009]);

function gatewayInbox(config) {
  const inbox = createInbox();
  let socket, reconnect, session;
  let sequence = null;
  let lastIdentify = 0;
  let delay = 1_000;
  let ready = false;
  let stopped = false;

  function retry() {
    if (stopped) return;
    const wait = session ? delay : Math.max(delay, lastIdentify + 5_000 - Date.now());
    reconnect = setTimeout(connect, wait);
    delay = Math.min(delay * 2, 30_000);
  }

  function connect() {
    let ws;
    try { ws = new WebSocket(`${session?.gateway ?? gateway}/?v=10&encoding=json`); }
    catch { retry(); return; }
    socket = ws;
    let heartbeatTimer, heartbeatStart;
    let acknowledged = true;
    const timeout = setTimeout(() => ws.close(4000), 15_000);
    const send = (op, d) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op, d }));
    };
    const heartbeat = () => { send(1, sequence); acknowledged = false; };
    const beginHeartbeats = (interval) => {
      heartbeatStart = setTimeout(() => {
        heartbeat();
        heartbeatTimer = setInterval(() => {
          if (acknowledged) heartbeat();
          else ws.close(4000);
        }, interval);
      }, Math.floor(Math.random() * interval));
    };
    const handshake = (interval) => {
      if (!Number.isFinite(interval) || interval < 1_000 || interval > 120_000 || heartbeatStart) return ws.close(4000);
      beginHeartbeats(interval);
      if (session && sequence !== null) {
        send(6, { token: config.botToken, session_id: session.id, seq: sequence });
        return;
      }
      lastIdentify = Date.now();
      const intents = 4096 | (config.channelIds.length ? 1 | 512 | 32768 : 0);
      send(2, { token: config.botToken, intents, properties: { os: process.platform, browser: 'DIFM', device: 'DIFM' } });
    };
    const dispatch = ({ t, d, s }) => {
      if (Number.isSafeInteger(s)) sequence = s;
      if (t === 'READY' && typeof d?.session_id === 'string') {
        session = { id: d.session_id, gateway: resumeGateway(d.resume_gateway_url) };
      }
      if (t === 'READY' || t === 'RESUMED') {
        clearTimeout(timeout);
        ready = true;
        delay = 1_000;
      }
      if (t === 'MESSAGE_CREATE') {
        const message = messageFrom(d, config);
        if (message) inbox.push(message);
      }
    };
    ws.addEventListener('message', ({ data }) => {
      if (stopped || typeof data !== 'string' || data.length > 2_000_000) return;
      let frame;
      try { frame = JSON.parse(data); } catch { return; }
      switch (frame?.op) {
        case 0: dispatch(frame); break;
        case 1: heartbeat(); break;
        case 7: ws.close(4000); break;
        case 9:
          if (frame.d !== true) { session = undefined; sequence = null; }
          ws.close(4000);
          break;
        case 10: handshake(frame.d?.heartbeat_interval); break;
        case 11: acknowledged = true; break;
      }
    });
    ws.addEventListener('error', () => ws.close(4000), { once: true });
    ws.addEventListener('close', ({ code }) => {
      clearTimeout(timeout);
      clearTimeout(heartbeatStart);
      clearInterval(heartbeatTimer);
      ready = false;
      if (resetClose.has(code)) { session = undefined; sequence = null; }
      if (!fatalClose.has(code)) retry();
    }, { once: true });
  }

  connect();
  return {
    receive: (cursor) => ({ updates: inbox.read(cursor), problem: !ready }),
    close() {
      stopped = true;
      clearTimeout(reconnect);
      socket?.close();
    },
  };
}

let listener;
export function receive({ credential, cursor }) {
  listener ??= gatewayInbox(configFor(credential));
  return listener.receive(cursor);
}

export function close() { listener?.close(); }

export async function deliver({ credential, peer, text, context }, signal) {
  let config;
  try { config = configFor(credential); } catch { return { kind: 'permanent-failure' }; }
  const dm = typeof peer?.chatId === 'string' && peer.chatId.startsWith('dm:');
  const channel = dm ? peer.chatId.slice(3) : peer?.chatId;
  if (!snowflake(peer?.userId) || !snowflake(channel) || (!dm && !config.channelIds.includes(channel)) ||
      typeof text !== 'string' || !text.trim() || text.length > 1800 ||
      (context !== undefined && !snowflake(context))) return { kind: 'permanent-failure' };
  let failure = '';
  try {
    const { status, data } = await request({ config, path: `/channels/${channel}/messages`, signal, body: {
      content: text, allowed_mentions: { parse: [], replied_user: false }, flags: 4,
      ...(context ? { message_reference: { message_id: context, channel_id: channel, fail_if_not_exists: true } } : {}),
    } });
    if (status === 429) return { kind: 'confirmed-no-effect' };
    if ([400, 401, 403, 404, 413].includes(status)) return { kind: 'permanent-failure' };
    if (snowflake(data?.id) && data.channel_id === channel) {
      return { kind: 'delivered', messageId: data.id, confirmation: 'accepted' };
    }
  } catch (error) { failure = error instanceof Error ? error.name : 'Error'; }
  // The app records a thrown send and reports it as uncertain. Only the error's class leaves the plugin.
  if (failure) throw new Error(`Discord send got no usable answer (${failure}).`);
  return { kind: 'uncertain' };
}
