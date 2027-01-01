import { writeFileSync } from 'node:fs';
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runBrowserHost } from '../../apps/desktop/dist/web/web-host/index.js';

// In the fixture, even an accidentally invoked provider cannot fetch a vendor.
const fetchLocal = globalThis.fetch;
globalThis.fetch = (resource, init) => {
  const url = new URL(typeof resource === 'string' || resource instanceof URL ? resource : resource.url);
  if (url.href === 'https://api.github.com/repos/AINSEP/DoItForMe/releases/latest' && init?.method === 'GET') {
    return Promise.resolve(Response.json({ tag_name: 'v99.10.2', draft: false, prerelease: false }));
  }
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Non-loopback request in tool coverage fixture');
  return fetchLocal(resource, init);
};
// Keep the real bundled Telegram adapter and use a loopback transport only in
// the disposable copy. Its stdio process has its own fetch implementation.
async function telegramBundle(origin) {
  const target = new URL(origin);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1') throw new Error('Expected loopback Telegram fixture');
  const bundle = join(process.env.TOOL_COVERAGE_FIXTURE, 'agent-plugins');
  await cp(join(process.cwd(), 'dist', 'agent-plugins'), bundle, { recursive: true });
  const server = join(bundle, 'telegram', 'server.mjs');
  const source = await readFile(server, 'utf8');
  const transport = `const fixtureFetch = (url, init) => {
    const request = new URL(url);
    if (request.origin !== 'https://api.telegram.org') throw new Error('Unexpected Telegram fixture request');
    return fetch(${JSON.stringify(target.origin)} + request.pathname, init);
  };
`;
  const port = 'fetch: globalThis.fetch,';
  if (!source.includes(port)) throw new Error('Telegram fixture lost its fetch port');
  await writeFile(server, transport + source.replace(port, 'fetch: fixtureFetch,'));
  return { bundledDir: bundle };
}

// The provider transport dials its own endpoint. Supply the loopback base URL
// at the provider boundary, leaving the real executor and vault in the path.
async function providerBundle(port) {
  const bundle = join(process.env.TOOL_COVERAGE_FIXTURE, 'agent-plugins');
  const source = join(process.cwd(), 'dist', 'agent-plugins');
  await cp(source, bundle, { recursive: true });
  const executor = join(bundle, 'fast-api', 'executor.mjs');
  await cp(executor, join(bundle, 'fast-api', 'runtime.mjs'));
  await writeFile(executor, `import { bindFastApiRuntime as bind } from './runtime.mjs';
    export function bindFastApiRuntime(runtime) {
      return bind({ ...runtime, runProviderToolTurn: (request, options) =>
        runtime.runProviderToolTurn({ ...request, baseUrl: 'http://127.0.0.1:${Number(port)}' }, options) });
    }`);
  return { bundledDir: bundle };
}

const provider = process.env.TOOL_COVERAGE_PROVIDER_PORT;
const telegram = process.env.TOOL_COVERAGE_TELEGRAM_ORIGIN;
await runBrowserHost({ env: process.env, appRoot: process.cwd(),
  ...(provider && await providerBundle(provider)),
  ...(telegram && await telegramBundle(telegram)),
  observeToolCatalog: (rows) => writeFileSync(join(process.env.TOOL_COVERAGE_FIXTURE, 'registry.json'), JSON.stringify(rows)),
});
