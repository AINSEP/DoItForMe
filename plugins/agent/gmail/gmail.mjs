const api = 'https://gmail.googleapis.com/gmail/v1/users/me/';
let accessToken;

export function configureStdioAccess() {
  accessToken = process.env.DIFM_MCP_ACCESS_TOKEN;
  delete process.env.DIFM_MCP_ACCESS_TOKEN;
}

export class MailError extends Error {}

export async function gmail({ path, query, method = 'GET', body, token = accessToken, signal }) {
  if (!token) throw new MailError('Connect Gmail through the Do It For Me plugin card.');
  const url = new URL(path, api);
  for (const [key, value] of Object.entries(query ?? {})) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) url.searchParams.append(key, item);
    }
  }
  const response = await fetch(url, {
    method, redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(8_000), ...(signal ? [signal] : [])]),
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401) throw new MailError('Gmail sign-in expired. Reconnect from the plugin card.');
    if (response.status === 403) throw new MailError('Gmail denied access. Check the selected account, scopes, and Google Workspace policy.');
    if (response.status === 404) throw new MailError('The Gmail message, thread, or draft was not found.');
    throw new MailError(`Gmail returned HTTP ${response.status}.`);
  }
  return response.json();
}

export function header({ payload, name }) {
  const value = payload?.headers?.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.value ?? '';
  return value.replace(/\r?\n[ \t]+/g, ' ');
}

export function decodeText({ bytes, charset }) {
  try { return new TextDecoder(charset ?? 'utf-8').decode(bytes); }
  catch { return bytes.toString('utf8'); }
}

export function displayHeader(value) {
  return value.replace(/(\?=)[ \t]+(?==\?)/g, '$1').replace(/=\?([^?\s]+)\?([bq])\?([^?]*)\?=/gi,
    (_word, charset, encoding, text) => {
      const quoted = text.replaceAll('_', ' ').replace(/=([a-f0-9]{2})/gi, (_pair, hex) => String.fromCharCode(parseInt(hex, 16)));
      const bytes = encoding.toLowerCase() === 'b' ? Buffer.from(text, 'base64') : Buffer.from(quoted, 'latin1');
      return decodeText({ bytes, charset });
    });
}

export function excerpt({ value, limit }) {
  let bytes = 0;
  let end = 0;
  for (const character of value) {
    // The host limits the serialized result. Account for JSON escapes as well as UTF-8.
    bytes += Buffer.byteLength(JSON.stringify(character)) - 2;
    if (bytes > limit) return { text: value.slice(0, end), truncated: true };
    end += character.length;
  }
  return { text: value, truncated: false };
}
