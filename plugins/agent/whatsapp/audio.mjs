import { mediaId, readCredential } from './whatsapp.mjs';

const limit = 2 * 1024 * 1024;
const types = new Map([
  ['audio/ogg', 'audio/ogg'], ['audio/mpeg', 'audio/mpeg'], ['audio/mp4', 'audio/mp4'],
  ['audio/aac', 'audio/aac'], ['audio/amr', 'audio/amr'], ['audio/webm', 'audio/webm'],
]);

async function readLimited(response, max) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > max) {
    await response.body?.cancel();
    throw new Error('WhatsApp media is unavailable or too large.');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.byteLength;
      if (size > max) throw new Error('WhatsApp media is too large.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
}

export async function loadAudio({ mediaId: id, credential }, signal) {
  if (typeof id !== 'string' || !mediaId.test(id)) throw new Error('Invalid media ID.');
  const { phoneNumberId, accessToken } = readCredential(credential);
  const options = {
    redirect: 'error', headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
  };
  const metadata = await fetch(`https://graph.facebook.com/v27.0/${id}?phone_number_id=${phoneNumberId}`, options);
  const { url, mime_type: type, file_size: size, id: returnedId } = JSON.parse((await readLimited(metadata, 8192)).toString('utf8'));
  const mime = typeof type === 'string' && types.get(type.split(';', 1)[0].trim().toLowerCase());
  if (!mime || String(returnedId) !== id || !Number.isSafeInteger(Number(size)) || Number(size) < 1 ||
      Number(size) > limit || typeof url !== 'string' || url.length > 4096 || !URL.canParse(url)) {
    throw new Error('WhatsApp voice note has an unsupported format or size.');
  }
  const source = new URL(url);
  if (source.origin !== 'https://lookaside.fbsbx.com' || source.username || source.password || source.hash ||
      source.pathname !== '/whatsapp_business/attachments/') throw new Error('Unexpected WhatsApp download URL.');
  const response = await fetch(source, options);
  return { mime, base64: (await readLimited(response, limit)).toString('base64') };
}
