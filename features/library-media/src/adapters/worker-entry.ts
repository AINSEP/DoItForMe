import { fileURLToPath, pathToFileURL } from 'node:url';

export function workerEntry({ owner, stem }: { owner: string; stem: string }) {
  const url = new URL(`./${stem}.${owner.endsWith('.ts') ? 'ts' : 'js'}`, owner);
  const file = fileURLToPath(url);
  // A packaged worker needs an on-disk entry. Builder unpacks its relative files and dependency closure.
  return pathToFileURL(file.replace(/([/\\]app\.asar)(?=[/\\])/u, '$1.unpacked'));
}
