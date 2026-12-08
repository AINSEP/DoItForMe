import { globSync, realpathSync } from 'node:fs';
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

export async function createWebRenderer({ appRoot, userData, token, port }: { appRoot: string; userData: string; token: string; port: string }) {
  const renderer = path.join(appRoot, 'src', 'renderer');
  const workspace = path.resolve(appRoot, '../..');
  const featureSources = globSync('src/features/*/{renderer,contracts}', { cwd: appRoot }).map((folder) => path.join(appRoot, folder));
  const pluginPages = globSync('plugins/agent/{difm-calendar,meetings}/src/{react,core}', { cwd: workspace }).map((folder) => path.join(workspace, folder));
  const livePackages = globSync('features/*/src/{core,react}', { cwd: workspace })
    .map((folder) => normalizePath(realpathSync(path.join(workspace, folder))));
  const server = await createServer({
    configFile: path.join(appRoot, 'vite.config.mts'),
    appType: 'custom',
    cacheDir: path.join(workspace, 'node_modules', '.vite-difm-web', port),
    envDir: false,
    server: {
      middlewareMode: true, ws: false, hmr: false, cors: false,
      fs: { allow: [renderer, ...featureSources, ...livePackages, ...pluginPages, path.join(appRoot, 'src', 'contracts'), path.join(workspace, 'packages'), path.join(workspace, 'node_modules'), path.join(appRoot, 'node_modules')] },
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
  const document = async ({ req, res }: { req: IncomingMessage; res: ServerResponse }) => {
    const html = await readFile(path.join(renderer, 'index.html'), 'utf8');
    const page = await server.transformIndexHtml('/', html, req.url);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', "script-src 'self' 'wasm-unsafe-eval'; frame-ancestors 'none'; form-action 'self'");
    res.end(page);
  };
  return { document, assets: server.middlewares, close: () => server.close() };
}
