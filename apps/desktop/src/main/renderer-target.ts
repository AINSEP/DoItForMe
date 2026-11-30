/**
 * @file Decides what the window loads, and which frames count as our own renderer.
 *
 * Pure (no Electron import) so it is unit-tested directly.
 */
import { pathToFileURL } from 'node:url';

export type RendererTarget =
  | { readonly kind: 'url'; readonly url: string }
  | { readonly kind: 'file'; readonly file: string };

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);

/**
 * The Vite dev URL in an unpackaged dev run, otherwise the built `index.html`. A packaged app
 * ignores `DIFM_RENDERER_URL`, and only a loopback http URL is accepted even in dev.
 */
export function resolveRendererTarget(
  { isPackaged, devUrl, indexFile }: { isPackaged: boolean; devUrl: string | undefined; indexFile: string },
): RendererTarget {
  if (isPackaged || !devUrl) return { kind: 'file', file: indexFile };
  const parsed = URL.canParse(devUrl) ? new URL(devUrl) : null;
  if (!parsed || parsed.protocol !== 'http:' || !LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`DIFM_RENDERER_URL must be a loopback http URL, got: ${devUrl}`);
  }
  return { kind: 'url', url: parsed.href };
}

/** True when `frameUrl` is the target page itself (any hash route), not some other page. */
export function isTrustedFrameUrl({ target, frameUrl }: { target: RendererTarget; frameUrl: string }): boolean {
  if (!URL.canParse(frameUrl)) return false;
  const frame = new URL(frameUrl);
  if (target.kind === 'url') return frame.origin === new URL(target.url).origin;
  const expected = pathToFileURL(target.file);
  return frame.protocol === 'file:' && frame.pathname === expected.pathname;
}
