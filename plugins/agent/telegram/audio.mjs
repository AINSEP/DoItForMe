const limit = 2 * 1024 * 1024;
const audioTypes = new Map([
  ['ogg', 'audio/ogg'], ['oga', 'audio/ogg'], ['opus', 'audio/ogg'], ['mp3', 'audio/mpeg'],
  ['m4a', 'audio/mp4'], ['mp4', 'audio/mp4'], ['wav', 'audio/wav'], ['webm', 'audio/webm'],
]);

async function readAudio(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Telegram voice note is unavailable or too large.');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks).toString('base64');
      size += value.byteLength;
      if (size > limit) throw new Error('Telegram voice note is too large.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
}

export function bindAudio({ call, fetch, timeout }) {
  return async ({ mediaId, credential, signal }) => {
    if (typeof mediaId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/u.test(mediaId)) throw new Error('Invalid voice note ID.');
    const file = await call({ credential, method: 'getFile', signal, body: { file_id: mediaId } });
    const path = file?.file_path;
    const mime = typeof path === 'string' && audioTypes.get(path.split('.').at(-1)?.toLowerCase());
    if (!mime || path.length > 256 || !/^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/u.test(path) ||
        file.file_size > limit) throw new Error('Telegram voice note has an unsupported format or size.');
    const response = await fetch(`https://api.telegram.org/file/bot${credential}/${path}`, {
      redirect: 'error', signal: AbortSignal.any([signal, timeout({ ms: 8000 })]),
    }).catch(() => { throw new Error('Could not download the Telegram voice note.'); });
    return { mime, base64: await readAudio(response) };
  };
}
