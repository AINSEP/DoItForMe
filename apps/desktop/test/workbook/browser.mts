import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import type { Page } from 'playwright-core';

export async function loadWorkbookFixture(page: Page) {
  const outputs = await build({ configFile: false, root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [react()], resolve: { dedupe: ['react', 'react-dom'] }, logLevel: 'warn',
    build: { write: false, minify: false, chunkSizeWarningLimit: 20_000 },
  });
  const files = new Map((Array.isArray(outputs) ? outputs : [outputs]).flatMap((result) =>
    'output' in result ? result.output.map((file) => ['/' + file.fileName, file.type === 'asset' ? file.source : file.code] as const) : []));
  const origin = 'http://workbook.test';
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const file = url.origin === origin && files.get(url.pathname);
    if (typeof file !== 'string' && !(file instanceof Uint8Array)) return route.abort();
    const contentType = url.pathname.endsWith('.html') ? 'text/html' : url.pathname.endsWith('.js') ? 'text/javascript' : 'text/css';
    return route.fulfill({ body: typeof file === 'string' ? file : Buffer.from(file), contentType });
  });
  await page.goto(origin + '/index.html');
}
