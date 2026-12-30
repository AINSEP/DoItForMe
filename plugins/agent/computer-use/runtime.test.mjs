import assert from 'node:assert/strict';
import { test } from 'node:test';
import { install } from './runtime.mjs';

// A checksum of the wrong length can never match, so the install would always fail on that platform.
for (const target of ['darwin-arm64', 'darwin-x64', 'win32-arm64', 'win32-x64']) {
  test(`Cua Driver pins a complete SHA-256 checksum for ${target}`, async (context) => {
    const [platform, arch] = target.split('-');
    const original = { platform: process.platform, arch: process.arch };
    const pretend = (host) => Object.entries(host).forEach(([key, value]) => Object.defineProperty(process, key, { value }));
    context.after(() => pretend(original));
    pretend({ platform, arch });
    const pinned = [];
    await install({
      root: 'runtime', exec: async () => {},
      download: async (_url, checksum) => { pinned.push(checksum); return 'archive'; },
    });
    assert.equal(pinned.length, 1);
    assert.match(pinned[0], /^[0-9a-f]{64}$/);
  });
}
