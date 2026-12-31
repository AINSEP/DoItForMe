import { randomBytes } from 'node:crypto';
import { globSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer as createUpgradeTarget, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import path from 'node:path';
import { createServer, normalizePath } from 'vite';
import { rendererHmrPath, rootAssetLinks, sendDocument, tokenTag, type WebRenderer } from './renderer.ts';

/** The live-reload server behind `pnpm run dev`. Without live reload Vite is not loaded at all, so it has no client socket to switch off. */
export async function createViteRenderer({ appRoot, userData, port }: { appRoot: string; userData: string; port: string }): Promise<WebRenderer> {
  // Only the checked browser-host upgrade path can forward to this unbound server.
  const upgradeTarget = createUpgradeTarget();
  const nonce = randomBytes(16).toString('hex');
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
    html: { cspNonce: nonce },
    server: {
      middlewareMode: true, cors: false,
      port: Number(port), ws: { server: upgradeTarget, path: rendererHmrPath, clientPort: Number(port) },
      fs: { allow: [renderer, ...featureSources, ...livePackages, ...pluginPages, path.join(appRoot, 'src', 'contracts'), path.join(workspace, 'packages'), path.join(workspace, 'node_modules'), path.join(appRoot, 'node_modules')] },
    },
    plugins: [{
      name: 'difm-web-bootstrap',
      transformIndexHtml: () => [tokenTag],
      configResolved: (config) => {
        // Vite merges fs.allow arrays; replace the desktop config's broader workspace allowlist.
        config.server.fs.allow = config.server.fs.allow.filter((entry) => entry !== normalizePath(workspace));
        config.server.fs.deny.push(`${normalizePath(userData)}/**`, '**/*.db*', '**/secrets-master.hex', '**/app-vault-key.hex', '**/vault.key');
      },
    }],
  });
  const document = async ({ req, res }: { req: IncomingMessage; res: ServerResponse }) => {
    const html = rootAssetLinks(await readFile(path.join(renderer, 'index.html'), 'utf8'));
    sendDocument({ res, nonce, page: await server.transformIndexHtml('/', html, req.url) });
  };
  return { document, assets: (req: IncomingMessage, res: ServerResponse) => server.middlewares(req, res), close: () => server.close(),
    hmr: (req: IncomingMessage, socket: Duplex, head: Buffer) => upgradeTarget.emit('upgrade', req, socket, head),
  };
}
