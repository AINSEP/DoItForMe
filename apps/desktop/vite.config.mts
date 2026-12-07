import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The strict loopback port can be overridden for an isolated development session. */
export const DEV_SERVER = { host: '127.0.0.1', port: Number(process.env['DIFM_DEV_PORT'] ?? 5178) } as const;

/**
 * Content-Security-Policy for the renderer, injected per mode. The production page loads only its
 * own bundle and the bundled PDF worker. Dev also allows React refresh and Vite's HMR socket.
 */
function contentSecurityPolicy(): Plugin {
  const base = `default-src 'self'; img-src 'self' data: blob:; media-src 'self' difm-media: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none'`;
  const frames = "frame-src 'self' https: difm-widget: difm-mcp-ui:";
  const policies = {
    build: `${base}; ${frames}; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:`,
    // `worker-src blob:`: Vite's dev client pings the server from a blob SharedWorker.
    serve: `${base}; ${frames} http://127.0.0.1:${DEV_SERVER.port}; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' ws://${DEV_SERVER.host}:${DEV_SERVER.port} ws://localhost:${DEV_SERVER.port}`,
  };
  let command: 'build' | 'serve' = 'build';
  return {
    name: 'difm-csp',
    configResolved: (config) => { command = config.command; },
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policies[command] }, injectTo: 'head-prepend' },
    ],
  };
}

/** Excalidraw's fonts (except the 12 MB CJK set) are served from the app instead of a CDN the CSP blocks. */
function excalidrawFonts(): Plugin {
  const entry = createRequire(import.meta.url).resolve('@excalidraw/excalidraw');
  const source = path.resolve(path.dirname(entry), '../prod/fonts');
  const families = ['Assistant', 'Cascadia', 'ComicShanns', 'Excalifont', 'Liberation', 'Lilita', 'Nunito', 'Virgil'];
  const file = /^\/([A-Za-z]+)\/([\w.-]+\.woff2)$/u;
  return {
    name: 'difm-excalidraw-fonts',
    configureServer: (server) => {
      server.middlewares.use('/excalidraw/fonts', (request, response, next) => {
        const match = file.exec(request.url ?? '');
        if (!match || !families.includes(match[1]!)) { next(); return; }
        try {
          const bytes = readFileSync(path.join(source, match[1]!, match[2]!));
          response.setHeader('Content-Type', 'font/woff2');
          response.end(bytes);
        } catch { next(); }
      });
    },
    generateBundle() {
      for (const family of families) {
        for (const name of readdirSync(path.join(source, family))) {
          this.emitFile({ type: 'asset', fileName: `excalidraw/fonts/${family}/${name}`, source: readFileSync(path.join(source, family, name)) });
        }
      }
    },
  };
}

export default defineConfig(({ command }) => ({
  root: path.join(here, 'src/renderer'),
  // Loaded over file:// when packaged, so every asset reference must be relative.
  base: './',
  // Keep a single React and parser instance across the app and its linked workspaces.
  resolve: {
    alias: [{ find: /^@jini-ai\/ui\/sketch-editor$/u, replacement: path.join(here, 'src/renderer/pages/design/sketch-editor-compat.ts') }],
    conditions: command === 'serve' ? ['@difm/source', ...defaultClientConditions] : [...defaultClientConditions],
    dedupe: ['react', 'react-dom', 'parse5'],
    preserveSymlinks: false,
  },
  // Prebundle dependencies behind lazy routes before the renderer mounts.
  optimizeDeps: { include: [
    'csv-parse/browser/esm/sync', '@jini-ai/ui/tab-strip', '@jini-ai/infra/events/outbox', 'pdfjs-dist/build/pdf.worker.min.mjs',
  ] },
  plugins: [react(), contentSecurityPolicy(), excalidrawFonts()],
  worker: { format: 'es' },
  build: {
    outDir: path.join(here, 'dist/renderer'),
    emptyOutDir: true,
  },
  server: {
    host: DEV_SERVER.host,
    port: DEV_SERVER.port,
    strictPort: true,
    fs: { allow: [path.resolve(here, '../..')] },
  },
}));
