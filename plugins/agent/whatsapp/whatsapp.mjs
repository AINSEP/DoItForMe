const graph = 'https://graph.facebook.com/v27.0';
export const phoneId = /^[1-9]\d{0,30}$/u;
export const recipientId = /^[1-9]\d{3,19}$/u;
export const mediaId = /^[1-9]\d{0,30}$/u;
export const messageId = /^wamid\.[A-Za-z0-9_+\/=-]{1,122}$/u;

export function readCredential(credential) {
  try {
    const config = JSON.parse(credential);
    if (typeof config.phoneNumberId === 'string' && phoneId.test(config.phoneNumberId) &&
        typeof config.accessToken === 'string' && /^[\w.-]{20,2048}$/u.test(config.accessToken) &&
        typeof config.appSecret === 'string' && /^[a-f\d]{32}$/iu.test(config.appSecret) &&
        typeof config.verifyToken === 'string' && /^[\w.-]{32,128}$/u.test(config.verifyToken)) return config;
  } catch {}
  throw new Error('Invalid WhatsApp Cloud API credentials.');
}

function request({ config, path = '', signal, body }) {
  return fetch(`${graph}/${config.phoneNumberId}${path}`, {
    method: body ? 'POST' : 'GET', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
    headers: { authorization: `Bearer ${config.accessToken}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
}

export async function inspect({ credential }, signal) {
  const config = readCredential(credential);
  try {
    const response = await request({ config, path: '?fields=display_phone_number', signal });
    if (response.ok) {
      const { id, display_phone_number: label } = await response.json();
      if (id === config.phoneNumberId && typeof label === 'string' && /^\+?[\d ()-]{4,32}$/u.test(label)) return { id, label };
    } else {
      await response.body?.cancel();
    }
  } catch {}
  throw new Error('WhatsApp could not verify the business number.');
}

export async function deliver({ credential, peer, text }, signal) {
  let config;
  try { config = readCredential(credential); }
  catch { return { kind: 'permanent-failure' }; }
  if (typeof peer?.chatId !== 'string' || !recipientId.test(peer.chatId) || peer.userId !== peer.chatId ||
      typeof text !== 'string' || !text.trim() || text.length > 4096) return { kind: 'permanent-failure' };
  try {
    const response = await request({ config, path: '/messages', signal, body: {
      messaging_product: 'whatsapp', recipient_type: 'individual', to: peer.chatId, type: 'text',
      text: { preview_url: false, body: text },
    } });
    if (response.ok) {
      const result = await response.json();
      const id = result.messages?.[0]?.id;
      if (result.messaging_product === 'whatsapp' && typeof id === 'string' && messageId.test(id)) {
        return { kind: 'delivered', messageId: id, confirmation: 'accepted' };
      }
    } else {
      const status = response.status;
      await response.body?.cancel();
      if (status === 429) return { kind: 'confirmed-no-effect' };
      if ([400, 401, 403, 404].includes(status)) return { kind: 'permanent-failure' };
    }
  } catch {}
  return { kind: 'uncertain' };
}
