import { rm } from 'node:fs/promises';
import path from 'node:path';
import { workerData } from 'node:worker_threads';
import { verifyArchive, writeArchive } from './archive.ts';
import { decryptArchive, encryptArchive } from './encryption.ts';
import { captureWorkspace, verifyCapturedData } from './snapshot.ts';

export type CaptureInput = {
  userData: string;
  env: NodeJS.ProcessEnv;
  staging: string;
  createdAt: string;
  output: string;
  passphrase?: string;
};

async function capture({ userData, env, staging, createdAt, output, passphrase }: CaptureInput) {
  const includesSecrets = passphrase !== undefined;
  const plain = includesSecrets ? path.join(staging, 'workspace') : output;
  const decrypted = path.join(staging, 'decrypted');
  await writeArchive({ file: plain, includesSecrets, createdAt, sources: captureWorkspace({ userData, env, staging, includesSecrets }) });
  if (passphrase) {
    await encryptArchive(plain, output, passphrase);
    await rm(plain);
    await decryptArchive(output, decrypted, passphrase);
  }
  const manifest = await verifyArchive({ source: includesSecrets ? decrypted : plain, encrypted: includesSecrets });
  verifyCapturedData({ staging, entries: manifest.entries, userData });
}

await capture(workerData as CaptureInput);
