import { randomUUID } from 'node:crypto';
import { MailError } from './gmail.mjs';

export const libraryFilesKey = 'difm/libraryFiles';
const types = new Set(['application/pdf', 'text/csv', 'image/png']);

export const wrapLines = (value) => value.match(/.{1,76}/g)?.join('\r\n') ?? '';

// Only Do It For Me fills this request metadata, after the person's approval. Tool arguments carry IDs alone.
export function libraryFiles({ ids, meta }) {
  if (ids === undefined) return [];
  const files = meta?.[libraryFilesKey];
  const usable = (file) => typeof file?.name === 'string' && /^[^/\\\x00-\x1f\x7f]{1,120}$/u.test(file.name) &&
    types.has(file.mime) && typeof file.base64 === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(file.base64);
  if (!Array.isArray(files) || files.length !== ids.length || !files.every(usable)) {
    throw new MailError('Do It For Me did not provide these files. Nothing was saved in Gmail.');
  }
  return files;
}

// RFC 2231: the name is percent-encoded, so no file name can end a header line or add a parameter.
function disposition(name) {
  const plain = name.replace(/[^\x20-\x7e]|["\\]/gu, '_');
  const encoded = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const pieces = encoded.match(/(?:%[0-9A-F]{2}|[^%]){1,20}/g);
  const extended = pieces.length === 1 ? [`filename*=UTF-8''${encoded}`]
    : pieces.map((piece, index) => `filename*${index}*=${index ? '' : "UTF-8''"}${piece}`);
  return ['Content-Disposition: attachment', ...(plain === name && name.length <= 60 ? [`filename="${name}"`] : extended)].join(';\r\n ');
}

/** The header lines and content of a message: its text alone, or the text followed by each file. */
export function content({ text, files }) {
  const body = ['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    wrapLines(Buffer.from(text, 'utf8').toString('base64'))];
  if (!files.length) return body;
  const boundary = `difm-${randomUUID()}`;
  const parts = files.map(({ name, mime, base64 }) => [`Content-Type: ${mime}`, 'Content-Transfer-Encoding: base64',
    disposition(name), '', wrapLines(base64)].join('\r\n'));
  return [`Content-Type: multipart/mixed; boundary="${boundary}"`, '',
    ...[body.join('\r\n'), ...parts].flatMap((part) => [`--${boundary}`, part]), `--${boundary}--`];
}
