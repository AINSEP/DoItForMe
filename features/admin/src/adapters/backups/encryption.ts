import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, open, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { maxBackupBytes } from '@difm/contracts';
import { readAt } from './archive.ts';

const magic = Buffer.from('DIFMENC1');
const saltSize = 16;
const nonceSize = 12;
const tagSize = 16;
const headerSize = magic.length + saltSize + nonceSize;

function deriveKey(passphrase: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(passphrase, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 ** 2 },
      (error, key) => { if (error) reject(error); else resolve(key); });
  });
}

export async function encryptArchive(source: string, target: string, passphrase: string) {
  const salt = randomBytes(saltSize);
  const nonce = randomBytes(nonceSize);
  const header = Buffer.concat([magic, salt, nonce]);
  const key = await deriveKey(passphrase, salt);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(header);
    await writeFile(target, header, { flag: 'wx', mode: 0o600 });
    await pipeline(createReadStream(source), cipher, createWriteStream(target, { flags: 'a' }));
    await appendFile(target, cipher.getAuthTag());
  } finally { key.fill(0); }
}

function catalogDecryptFailure(cause: unknown) {
  return new Error('Could not decrypt the backup. Check the passphrase and archive.', { cause });
}

export async function decryptArchive(source: string, target: string, passphrase?: string) {
  const file = await open(source, 'r');
  try {
    const { size } = await file.stat();
    if (size < magic.length || size > maxBackupBytes) throw new Error('Invalid backup size.');
    if (!(await readAt(file, magic.length, 0)).equals(magic)) return false;
    if (!passphrase) throw new Error('Enter the passphrase for this encrypted backup.');
    if (size <= headerSize + tagSize) throw new Error('The encrypted backup is incomplete.');
    const header = await readAt(file, headerSize, 0);
    const tag = await readAt(file, tagSize, size - tagSize);
    const key = await deriveKey(passphrase, header.subarray(magic.length, magic.length + saltSize));
    try {
      const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(-nonceSize)).setAAD(header).setAuthTag(tag);
      await pipeline(createReadStream(source, { start: headerSize, end: size - tagSize - 1 }),
        decipher, createWriteStream(target, { flags: 'wx', mode: 0o600 }));
    } catch (error) {
      throw catalogDecryptFailure(error);
    } finally { key.fill(0); }
    return true;
  } finally { await file.close(); }
}
