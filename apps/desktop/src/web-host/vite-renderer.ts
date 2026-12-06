import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { createServer, normalizePath, type Plugin } from 'vite';
import { webBridge } from '../contracts/web-transport.ts';

function disableViteClientSocket(): Plugin {
  return {
    name: 'difm-no-vite-client-socket',
    enforce: 'post',
    transform: (code, id) => {
      if (!normalizePath(id).endsWith('/vite/dist/client/client.mjs')) return;
      // Vite 8 still connects in middleware mode with ws disabled. Keep its CSS helpers.
      return code.replace('transport.connect(createHMRHandler(handleMessage));', '');
    },
  };
}

/** The Slides presentation frame inherits this policy; it runs exactly reveal.js and its start-up script inline. */
function presentationHashes(appRoot: string) {
  return [path.resolve(appRoot, '../../node_modules/reveal.js/dist/reveal.js'), path.join(appRoot, 'src/renderer/pages/slides/reveal-frame.js')]
    .map((file) => `'sha256-${createHash('sha256').update(readFileSync(file, 'utf8')).digest('base64')}'`).join(' ');
}

export async function createWebRenderer({ appRoot, userData, token, port }: { appRoot: string; userData: string; token: string; port: string }) {
  const renderer = path.join(appRoot, 'src', 'renderer');
  const workspace = path.resolve(appRoot, '../..');
  const server = await createServer({
    configFile: path.join(appRoot, 'vite.config.mts'),
    appType: 'custom',
    cacheDir: path.join(workspace, 'node_modules', '.vite-difm-web', port),
    envDir: false,
    server: {
      middlewareMode: true, ws: false, hmr: false, cors: false,
      fs: { allow: [renderer, path.join(appRoot, 'src', 'contracts'), path.join(workspace, 'packages'), path.join(workspace, 'node_modules'), path.join(appRoot, 'node_modules')] },
    },
    plugins: [disableViteClientSocket(), {
      name: 'difm-web-bootstrap',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { name: webBridge.token, content: token }, injectTo: 'head' }],
      configResolved: (config) => {
        // Vite merges fs.allow arrays; replace the desktop config's broader workspace allowlist.
        config.server.fs.allow = config.server.fs.allow.filter((entry) => entry !== normalizePath(workspace));
        config.server.fs.deny.push(`${normalizePath(userData)}/**`, '**/*.db*', '**/secrets-master.hex', '**/app-vault-key.hex', '**/vault.key');
      },
    }],
  });
  const scriptHashes = presentationHashes(appRoot);
  const document = async ({ req, res }: { req: IncomingMessage; res: ServerResponse }) => {
    const html = await readFile(path.join(renderer, 'index.html'), 'utf8');
    const page = await server.transformIndexHtml('/', html, req.url);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', `script-src 'self' 'wasm-unsafe-eval' ${scriptHashes}; frame-ancestors 'none'; form-action 'self'`);
    res.end(page);
  };
  return { document, assets: server.middlewares, close: () => server.close() };
}
