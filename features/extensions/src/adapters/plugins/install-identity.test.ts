import assert from 'node:assert/strict';
import { chmod, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { zipFolder } from '../../react/folder-package.ts';
import { bindAgentPackages } from './agent-packages.ts';

function zip(name: string) {
  const manifest = JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name, version: '1.0.0', description: 'Made-up test plugin.' });
  return zipFolder([{ path: 'plugin.json', file: new Blob([manifest]) }], { maxBytes: 1024 * 1024 });
}

// A socket cannot be opened for reading, even by root, and the failure is not one Jini reads as settled damage.
async function replaceWithSocket(file: string) {
  // Jini makes an installed folder read-only, which stops everyone except root from replacing a file in it.
  await chmod(path.dirname(file), 0o700);
  await rm(file, { force: true });
  const server = createServer();
  const cwd = process.cwd();
  // Socket paths are limited to about 100 characters, so bind by name from the folder itself.
  process.chdir(path.dirname(file));
  try { await new Promise<void>((done, fail) => { server.once('error', fail).listen(path.basename(file), done); }); }
  finally { process.chdir(cwd); }
  return server;
}

test('an unreadable installed plugin refuses the next install with a message a person can act on', { skip: process.platform === 'win32' }, async (context) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-id-'));
  let installed: string | undefined;
  context.after(async () => {
    if (installed) await chmod(installed, 0o700);
    await rm(userData, { recursive: true, force: true });
  });
  const packages = bindAgentPackages({ userData });
  await packages.load({ bytes: await zip('first'), bundled: false, previewOnly: false });
  const manifest = (await readdir(userData, { recursive: true })).find((file) => file.endsWith('plugin.json'))!;
  installed = path.join(userData, path.dirname(manifest));
  const server = await replaceWithSocket(path.join(userData, manifest));
  context.after(() => server.close());
  await assert.rejects(packages.load({ bytes: await zip('second'), bundled: false, previewOnly: false }), {
    code: 'IDENTITY_UNVERIFIABLE',
    message: /^Plugin '.+': its installed plugin\.json could not be read \(\w+\).+Nothing was installed\. Check the installed plugin files and their permissions, then try again\.$/u,
  });
});
