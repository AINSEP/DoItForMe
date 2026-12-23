import { readFile, realpath, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { sendDocument, tokenTag, type WebRenderer } from './renderer.ts';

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
  return html.replace(lastFrameSource, `difm-mcp-ui: http://127.0.0.1:${port};`).replace('</head>', `${token}\n  </head>`);
}

/** The real file behind a request, or undefined when it is not a servable file inside the folder. */
async function assetFile({ folder, url }: { folder: string; url: string }) {
  try {
    const { pathname } = new URL(url, 'http://localhost');
    const file = await realpath(path.join(folder, decodeURIComponent(pathname)));
    const inside = path.relative(folder, file);
    // The page is only served with its token and policy. Some disks ignore letter case.
    if (inside.startsWith('..' + path.sep) || path.isAbsolute(inside) || inside.toLowerCase() === 'index.html') return undefined;
    return (await stat(file)).isFile() ? file : undefined;
  } catch (error) {
    if (error instanceof URIError || ['ENOENT', 'ENOTDIR', 'ENAMETOOLONG', 'ERR_INVALID_ARG_VALUE'].includes((error as NodeJS.ErrnoException).code ?? '')) return undefined;
    throw error;
  }
}

async function serveAsset({ folder, req, res }: { folder: string; req: IncomingMessage; res: ServerResponse }) {
  const file = await assetFile({ folder, url: req.url ?? '/' });
  if (!file) { res.writeHead(404).end(); return; }
  const body = await readFile(file);
  res.setHeader('Content-Type', contentTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
  res.end(body);
}

/** Serves the `vite build` output, without Vite in the app process. */
export async function createBuiltRenderer({ appRoot, port }: { appRoot: string; port: string }): Promise<WebRenderer> {
  const built = path.join(appRoot, 'dist', 'renderer');
  const page = await readPage({ folder: built, port });
  const folder = await realpath(built);
  return {
    document: ({ res }) => sendDocument({ res, page }),
    assets: (req, res) => serveAsset({ folder, req, res }),
    close: async () => {},
  };
}
