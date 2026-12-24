export class ServiceRejected extends Error {}

function connectionDetails() {
  const endpoint = process.env.DIFM_PLUGIN_ENDPOINT;
  const token = process.env.DIFM_PLUGIN_API_KEY;
  const url = endpoint && URL.parse(endpoint);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
      !token || !/^[\x21-\x7e]{1,8192}$/u.test(token)) throw new Error('Connect Home Assistant using its URL and a long-lived access token.');
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = `${url.pathname.replace(/\/+$/u, '')}/api/websocket`;
  return { url, token };
}

class InvalidResponse extends Error {
  constructor(cause) {
    super('Home Assistant returned an invalid response.', { cause });
  }
}

function startSession({ url, token, signal }) {
  const socket = new WebSocket(url);
  const ready = Promise.withResolvers();
  const pending = new Map();
  let id = 0;
  let finished;
  const fail = (error) => {
    finished ??= error;
    ready.reject(finished);
    for (const reply of pending.values()) reply.reject(finished);
    pending.clear();
    socket.close();
  };
  const abort = () => fail(new Error('The Home Assistant request was interrupted or timed out.'));
  signal.addEventListener('abort', abort, { once: true });
  const unavailable = () => fail(new Error('Home Assistant could not be reached. Check the URL and network access.'));
  socket.addEventListener('error', unavailable);
  socket.addEventListener('close', unavailable);
  socket.addEventListener('message', ({ data }) => {
    try {
      if (typeof data !== 'string' || data.length > 16_000_000) throw new Error('invalid response');
      const message = JSON.parse(data, (_, value) => typeof value === 'string' ? value.replaceAll(token, '[redacted]') : value);
      switch (message.type) {
        case 'auth_required': socket.send(JSON.stringify({ type: 'auth', access_token: token })); break;
        case 'auth_ok': ready.resolve(); break;
        case 'auth_invalid': fail(new Error('Home Assistant rejected the access token.')); break;
        case 'result': {
          const reply = pending.get(message.id);
          if (!reply) break;
          pending.delete(message.id);
          if (message.success === true) reply.resolve(message.result);
          else reply.reject(new ServiceRejected('Home Assistant rejected the request. Check permissions and service support.'));
        }
      }
    } catch (error) {
      const failure = new InvalidResponse(error);
      fail(failure);
    }
  });
  return {
    ready: ready.promise,
    request: (type, params = {}) => {
      signal.throwIfAborted();
      if (finished) throw finished;
      const requestId = ++id;
      const reply = Promise.withResolvers();
      socket.send(JSON.stringify({ ...params, id: requestId, type }));
      pending.set(requestId, reply);
      return reply.promise;
    },
    close: () => { signal.removeEventListener('abort', abort); socket.close(); },
  };
}

export async function withHomeAssistant(signal, use) {
  signal = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
  signal.throwIfAborted();
  const session = startSession({ ...connectionDetails(), signal });
  try {
    await session.ready;
    return await use(session.request);
  } finally { session.close(); }
}
