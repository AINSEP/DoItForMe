// Native Messaging frames use the platform's byte order and four-byte lengths.
import { endianness } from 'node:os';

const little = endianness() === 'LE';
export const maxHostFrame = 1024 * 1024;
export const maxExtensionFrame = 2 * 1024 * 1024;

export async function* frames(stream, limit) {
  let buffer = Buffer.alloc(0);
  for await (const chunk of stream) {
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
    while (buffer.length >= 4) {
      const length = little ? buffer.readUInt32LE(0) : buffer.readUInt32BE(0);
      if (length < 2 || length > limit) throw new Error('Invalid native message length.');
      if (buffer.length < 4 + length) break;
      const end = 4 + length;
      yield buffer.subarray(0, end);
      buffer = buffer.subarray(end);
    }
  }
  if (buffer.length) throw new Error('Incomplete native message.');
}

export function writeMessage(stream, message, limit = maxHostFrame) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  if (body.length > limit || stream.destroyed || stream.writableLength > limit) throw new Error('Native connection cannot accept the message.');
  const header = Buffer.alloc(4);
  if (little) header.writeUInt32LE(body.length);
  else header.writeUInt32BE(body.length);
  stream.write(Buffer.concat([header, body]));
}
