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
    headers: { authorization: `Bearer ${config.accessToken}`, ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }) },
    body: body instanceof FormData ? body : body && JSON.stringify(body),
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

async function send(config, peer, content, signal) {
  let failure = '';
  try {
    const response = await request({ config, path: '/messages', signal, body: {
      messaging_product: 'whatsapp', recipient_type: 'individual', to: peer.chatId, ...content,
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
  } catch (error) { failure = error instanceof Error ? error.name : 'Error'; }
  // The app records a thrown send and reports it as uncertain. Only the error's class leaves the plugin.
  if (failure) throw new Error(`WhatsApp send got no usable answer (${failure}).`);
  return { kind: 'uncertain' };
}

function validPeer(peer) {
  return typeof peer?.chatId === 'string' && recipientId.test(peer.chatId) && peer.userId === peer.chatId;
}

export async function deliver({ credential, peer, text }, signal) {
  let config;
  try { config = readCredential(credential); }
  catch { return { kind: 'permanent-failure' }; }
  if (!validPeer(peer) || typeof text !== 'string' || !text.trim() || text.length > 4096) return { kind: 'permanent-failure' };
  return send(config, peer, { type: 'text', text: { preview_url: false, body: text } }, signal);
}

export async function attach({ credential, peer, attachment }, signal) {
  try {
    const config = readCredential(credential);
    const { name, mime, base64 } = attachment;
    if (!validPeer(peer) || !/^[^/\\\x00-\x1f]{1,120}$/u.test(name) || !['application/pdf', 'text/csv', 'image/png'].includes(mime) ||
        typeof base64 !== 'string' || !base64 || base64.length > 350000 || !/^[A-Za-z0-9+/]+={0,2}$/u.test(base64))
      return { kind: 'permanent-failure' };
    // Cloud API documents do not accept text/csv. Upload the same UTF-8 CSV as text with its .csv filename.
    const uploadMime = mime === 'text/csv' ? 'text/plain' : mime;
    const body = new FormData();
    body.set('messaging_product', 'whatsapp');
    body.set('type', uploadMime);
    body.set('file', new Blob([Buffer.from(base64, 'base64')], { type: uploadMime }), name);
    const response = await request({ config, path: '/media', signal, body });
    if (!response.ok) {
      const status = response.status;
      await response.body?.cancel();
      return { kind: status === 429 ? 'confirmed-no-effect' : 'permanent-failure' };
    }
    const { id } = await response.json();
    if (typeof id !== 'string' || !phoneId.test(id)) return { kind: 'permanent-failure' };
    const content = mime === 'image/png' ? { type: 'image', image: { id, caption: name } }
      : { type: 'document', document: { id, filename: name } };
    return send(config, peer, content, signal);
  } catch {
    return { kind: 'uncertain' };
  }
}
