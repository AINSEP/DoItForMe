import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runBrowserHost } from '../../apps/desktop/dist/web/web-host/index.js';

// In the fixture, even an accidentally invoked provider cannot fetch a vendor.
const fetchLocal = globalThis.fetch;
globalThis.fetch = (resource, init) => {
  const url = new URL(typeof resource === 'string' || resource instanceof URL ? resource : resource.url);
  if (url.href === 'https://api.github.com/repos/AINSEP/DoItForMe/releases/latest' &&
      init?.method === 'GET' && init.redirect === 'error' && init.credentials === 'omit' &&
      init.signal && new Headers(init.headers).has('user-agent')) {
    return Promise.resolve(Response.json({ tag_name: 'v99.10.2', draft: false, prerelease: false }));
  }
  if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Non-loopback request in tool coverage fixture');
  return fetchLocal(resource, init);
};
await runBrowserHost({ env: process.env, appRoot: process.cwd(),
  observeToolCatalog: (rows) => writeFileSync(join(process.env.TOOL_COVERAGE_FIXTURE, 'registry.json'), JSON.stringify(rows)),
});
