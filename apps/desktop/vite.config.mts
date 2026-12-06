import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));

/** The strict loopback port can be overridden for an isolated development session. */
export const DEV_SERVER = { host: '127.0.0.1', port: Number(process.env['DIFM_DEV_PORT'] ?? 5178) } as const;

/**
 * Content-Security-Policy for the renderer, injected per mode. The production page loads only its
 * own bundle and the bundled PDF worker. Dev also allows React refresh and Vite's HMR socket.
 */
const revealUmd = path.resolve(here, '../../node_modules/reveal.js/dist/reveal.js');

/**
 * The Slides presentation frame (a sandboxed srcdoc that inherits this policy) runs exactly two inline scripts:
 * reveal.js and its start-up script. Production allows them by hash only.
 */
function presentationScriptHashes() {
  return [revealUmd, path.resolve(here, 'src/renderer/pages/slides/reveal-frame.js')]
    .map((file) => `'sha256-${createHash('sha256').update(readFileSync(file, 'utf8')).digest('base64')}'`).join(' ');
}

function contentSecurityPolicy(): Plugin {
  const base = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' difm-media: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-src 'self' https: difm-widget:";
  const policies = {
    build: `${base}; script-src 'self' 'wasm-unsafe-eval' ${presentationScriptHashes()}; worker-src 'self' blob:`,
    // `worker-src blob:`: Vite's dev client pings the server from a blob SharedWorker.
    serve: `${base}; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' ws://${DEV_SERVER.host}:${DEV_SERVER.port} ws://localhost:${DEV_SERVER.port}`,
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
  const source = path.resolve(here, '../../node_modules/@excalidraw/excalidraw/dist/prod/fonts');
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

export default defineConfig({
  root: path.join(here, 'src/renderer'),
  // Loaded over file:// when packaged, so every asset reference must be relative.
  base: './',
  // The Admin preview shell imports the parser from the hoisted UI package.
  resolve: {
    dedupe: ['react', 'react-dom', 'parse5'],
    // reveal.js's UMD build loads as a classic script in the sandboxed presentation frame; its package exports only the ES build.
    alias: [{ find: /^difm-reveal-umd(\?.*)?$/u, replacement: `${revealUmd}$1` }],
  },
  // Prebundle the chart studio parser before the first route loads.
  optimizeDeps: { include: ['csv-parse/browser/esm/sync'], exclude: ['difm-reveal-umd'] },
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
});
