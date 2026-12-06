import { ImapFlow } from 'imapflow';
import { hostname } from './mail-message.mjs';

const tls = { minVersion: 'TLSv1.2', rejectUnauthorized: true };

function characters(value, max) {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
}

export function serverFor(value, defaultPort) {
  if (!hostname(value?.host) || !characters(value?.user, 254) || !characters(value?.password, 512) ||
      (value.port !== undefined && (!Number.isInteger(value.port) || value.port < 1 || value.port > 65535))) {
    throw new Error('Invalid mail server credentials.');
  }
  return { host: value.host, port: value.port ?? defaultPort, auth: { user: value.user, pass: value.password }, tls };
}

export async function withInbox(config, signal, work) {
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
