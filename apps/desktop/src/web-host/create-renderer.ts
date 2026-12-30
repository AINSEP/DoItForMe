import { createBuiltRenderer } from './built-renderer.ts';
import type { WebRenderer } from './renderer.ts';

export async function createWebRenderer({ appRoot, userData, port, liveReload }: {
  appRoot: string; userData: string; port: string; liveReload?: boolean;
}): Promise<WebRenderer> {
  if (!liveReload) return createBuiltRenderer({ appRoot, port });
  // Vite costs the app process memory and startup time, so only live reload loads it.
  const { createViteRenderer } = await import('./vite-renderer.ts');
  return createViteRenderer({ appRoot, userData, port });
}
