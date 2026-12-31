import { sendFileResponse } from '@jini-ai/http-kit/node-bridge';
import { open, readFile, realpath, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { rootAssetLinks, sendDocument, tokenTag, type WebRenderer } from './renderer.ts';

type ManifestEntry = { file: string; css?: string[]; assets?: string[] };

async function readBuiltFiles(folder: string) {
  const manifest = await readFile(path.join(folder, '.vite', 'manifest.json'), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '{}';
    throw error;
  });
  const entries = Object.values(JSON.parse(manifest) as Record<string, ManifestEntry>);
  return new Set(entries.flatMap(({ file, css = [], assets = [] }) => [file, ...css, ...assets]));
}

const contentTypes: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8', '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

// The only source the built page's policy lacks here: the sandbox frame runs on the loopback address.
const lastFrameSource = 'difm-mcp-ui:;';

async function readPage({ folder, port }: { folder: string; port: string }) {
  let html: string;
  try {
    html = await readFile(path.join(folder, 'index.html'), 'utf8');
  } catch (error) {
    const message = `The built pages are missing from ${folder}. Run "pnpm --filter difm-desktop run build:web" first.`;
    console.error('[difm] ' + message);
    throw new Error(message, { cause: error });
  }
  if (!html.includes(lastFrameSource) || !html.includes('</head>')) throw new Error(`The built page in ${folder} is not the expected build.`);
  const token = `<meta name="${tokenTag.attrs.name}" content="">`;
  return rootAssetLinks(html).replace(lastFrameSource, `difm-mcp-ui: http://127.0.0.1:${port};`).replace('</head>', `${token}\n  </head>`);
}

/** The real file behind a request, or undefined when it is not a servable file inside the folder. */
async function assetFile({ folder, url }: { folder: string; url: string }) {
  try {
    const pathname = decodeURIComponent(new URL(url, 'http://localhost').pathname);
    const file = await realpath(path.join(folder, pathname));
    const inside = path.relative(folder, file);
    // The page is only served with its token and policy. Some disks ignore letter case.
    if (inside.startsWith('..' + path.sep) || path.isAbsolute(inside) || inside.toLowerCase() === 'index.html') return undefined;
    const name = inside.split(path.sep).join('/');
    if (name.startsWith('.vite/') || !(await stat(file)).isFile()) return undefined;
    return { file, name, canonical: pathname === '/' + name };
  } catch (error) {
    if (error instanceof URIError || ['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined;
    throw error;
  }
}

async function openAssetVariant(folder: string, name: string, encoding: 'br' | 'gzip') {
  if (encoding !== 'gzip') return undefined;
  const url = '/' + name.split('/').map(encodeURIComponent).join('/') + '.gz';
  const compressed = await assetFile({ folder: path.join(folder, '.vite', 'gzip'), url });
  return compressed ? open(compressed.file) : undefined;
}

async function serveAsset({ folder, builtFiles, req, res }: {
  folder: string; builtFiles: ReadonlySet<string>; req: IncomingMessage; res: ServerResponse;
}) {
  const asset = await assetFile({ folder, url: req.url ?? '/' });
  if (!asset) { res.writeHead(404).end(); return; }
  const name = path.posix.basename(asset.name);
  // Only cache the build's own URL. An alias can point to different bytes on the next build.
  const contentHash = asset.canonical && builtFiles.has(asset.name) ? /-([\w-]{8})\.[^.]+$/u.exec(name)?.[1] : undefined;
  const contentType = contentTypes[path.extname(name).toLowerCase()] ?? 'application/octet-stream';
  const openCompressed = /^text\/(?:javascript|css|html);/u.test(contentType)
    ? (encoding: 'br' | 'gzip') => openAssetVariant(folder, asset.name, encoding)
    : undefined;
  await sendFileResponse({
    request: req, response: res, file: await open(asset.file), contentType,
    contentSecurityPolicy: "frame-ancestors 'none'",
  }, { builtFile: { name, contentHash, openCompressed } });
}

/** Serves the `vite build` output, without Vite in the app process. */
export async function createBuiltRenderer({ appRoot, port }: { appRoot: string; port: string }): Promise<WebRenderer> {
  const built = path.join(appRoot, 'dist', 'renderer');
  const page = await readPage({ folder: built, port });
  const folder = await realpath(built);
  const builtFiles = await readBuiltFiles(folder);
  return {
    document: ({ res }) => sendDocument({ res, page }),
    assets: (req, res) => serveAsset({ folder, builtFiles, req, res }),
    close: async () => {},
  };
}
