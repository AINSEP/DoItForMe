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
function contentSecurityPolicy(): Plugin {
  const base = "default-src 'self'; img-src 'self' data: blob:; media-src 'self' difm-media: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-src 'self' https: difm-widget:";
  const policies = {
    build: `${base}; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:`,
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

export default defineConfig({
  root: path.join(here, 'src/renderer'),
  // Loaded over file:// when packaged, so every asset reference must be relative.
  base: './',
  // The Admin preview shell imports the parser from the hoisted UI package.
  resolve: { dedupe: ['react', 'react-dom', 'parse5'] },
  // Prebundle the chart studio parser before the first route loads.
  optimizeDeps: { include: ['csv-parse/browser/esm/sync'] },
  plugins: [react(), contentSecurityPolicy()],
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
