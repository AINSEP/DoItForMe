import { createHash } from 'node:crypto';
import { simpleParser } from 'mailparser';

const hostLabel = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const hostPattern = new RegExp(`^${hostLabel}(?:\\.${hostLabel})*$`, 'iu');
export const hostname = (value) => typeof value === 'string' && value.length <= 253 && hostPattern.test(value);

export function address(value) {
  if (typeof value !== 'string' || value.length > 128) return;
  const [local, domain, extra] = value.split('@');
  if (extra === undefined && /^[\w+.-]{1,64}$/u.test(local) && !/(^\.|\.\.|\.$)/u.test(local) &&
      hostname(domain) && domain.includes('.')) return `${local}@${domain.toLowerCase()}`;
}

export const messageId = (value) => typeof value === 'string' && value.length <= 180 &&
  /^<[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9.-]+>$/iu.test(value);

function rawHeaders(source) {
  const end = source.indexOf('\r\n\r\n');
  const lf = end < 0 ? source.indexOf('\n\n') : end;
  if (lf < 0 || lf > 32_768) return new Map();
  const headers = new Map();
  for (const line of source.subarray(0, lf).toString('latin1').replace(/\r?\n[ \t]+/gu, ' ').split(/\r?\n/u)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    const values = headers.get(name) ?? [];
    values.push(value);
    headers.set(name, values);
  }
  return headers;
}

function authParts(value) {
  const parts = [''];
  let quote = false;
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const character = value[i];
    if ((quote || depth) && character === '\\') {
      if (quote) parts[parts.length - 1] += character + (value[i + 1] ?? '');
      i++;
      continue;
    }
    if (!quote && character === '(') {
      if (!depth) parts[parts.length - 1] += ' ';
      depth++;
    } else if (!quote && character === ')') {
      if (!depth) return [];
      depth--;
    } else if (!depth) {
      if (character === '"') quote = !quote;
      if (character === ';' && !quote) parts.push('');
      else parts[parts.length - 1] += character;
    }
  }
  return depth || quote ? [] : parts.map((part) => part.trim());
}

function authenticated(headers, authservId, domain) {
  const value = headers.get('authentication-results')?.[0];
  if (!value || value.length > 4096) return false;
  const [service, ...results] = authParts(value);
  if (service?.toLowerCase().split(/\s+/u)[0] !== authservId) return false;
  const dmarc = results.filter((result) => /^dmarc(?:\/\d+)?\s*=/iu.test(result));
  if (dmarc.length !== 1 || !/^dmarc(?:\/\d+)?\s*=\s*pass(?:\s|$)/iu.test(dmarc[0])) return false;
  const fields = dmarc[0].match(/[^\s"]+(?:"(?:[^"\\]|\\.)*")?|"(?:(?:[^"\\]|\\.))*"/gu) ?? [];
  const from = fields.filter((field) => /^header\.from=/iu.test(field));
  return from.length === 1 && from[0].slice('header.from='.length).replace(/^"|"$/gu, '').toLowerCase() === domain;
}

function plainText(mail) {
  const subject = (mail.subject ?? '').trim();
  if (/^\/pair [a-f0-9]{32}$/u.test(subject)) return subject;
  return (mail.text ?? '').replace(/\r\n/gu, '\n')
    .split(/^>|^On [^\n]{1,300} wrote:\s*$|^-----Original Message-----\s*$|^-- $/mu, 1)[0].trim();
}

const subject = (value) => typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 150) : '';

export async function incoming({ source, internalDate }, config) {
  const at = new Date(internalDate).getTime();
  if (!Number.isSafeInteger(at) || at < Date.now() - 5 * 60_000 || at > Date.now() + 60_000) return;
  const headers = rawHeaders(source);
  const automatic = headers.get('auto-submitted');
  if (headers.get('from')?.length !== 1 || headers.get('message-id')?.length !== 1 ||
      headers.has('list-id') || (automatic && (automatic.length !== 1 || automatic[0].toLowerCase() !== 'no'))) return;
  const id = headers.get('message-id')[0];
  if (!messageId(id)) return;
  const mail = await simpleParser(source, { skipTextToHtml: true, skipImageLinks: true });
  const sender = mail.from?.value?.length === 1 ? address(mail.from.value[0].address) : undefined;
  if (!sender || sender === config.address || !authenticated(headers, config.authservId, sender.split('@')[1])) return;
  const text = plainText(mail);
  if (!text || text.length > 512) return;
  const parent = messageId(mail.inReplyTo) ? mail.inReplyTo : undefined;
  const references = [mail.references].flat().filter(messageId).slice(-2);
  return {
    chatId: sender, userId: sender, text,
    ...(parent && parent.length <= 128 ? { replyTo: { userId: config.address, messageId: parent } } : {}),
    event: {
      id: createHash('sha256').update(JSON.stringify([sender, id])).digest('hex'), at,
      context: JSON.stringify({ id, references, subject: subject(mail.subject) }),
    },
  };
}

export async function htmlExcerpt(bytes) {
  const header = Buffer.from('Content-Type: text/html; charset=utf-8\r\n\r\n');
  const mail = await simpleParser(Buffer.concat([header, bytes]), { skipTextToHtml: true, skipImageLinks: true });
  return mail.text || '';
}

export function replyHeaders(context) {
  const value = JSON.parse(context);
  if (!messageId(value?.id) || !Array.isArray(value.references) || value.references.length > 2 ||
      !value.references.every(messageId)) throw new Error('Invalid email thread.');
  const original = subject(value.subject);
  return {
    subject: original ? (/^re:/iu.test(original) ? original : `Re: ${original}`) : 'Re: DIFM',
    inReplyTo: value.id, references: [...new Set([...value.references, value.id])],
  };
}
