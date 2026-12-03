declare global { interface Window { EXCALIDRAW_ASSET_PATH?: string | string[] } }

// Imported before Excalidraw: its fonts are served by the app (see vite.config.mts) instead of a CDN the CSP blocks.
window.EXCALIDRAW_ASSET_PATH = new URL('./excalidraw/', location.href.split('#')[0]).href;

/**
 * Excalidraw always appends its CDN (esm.sh) after the local font URL in every FontFace source, and Chromium checks
 * each source against the CSP up front, which logs one blocked request per font. Dropping the CDN entries keeps the
 * fonts local and the console quiet. Sources with only a CDN entry are left alone.
 */
const cdnSource = /,\s*url\(["']?https:\/\/esm\.sh\/@excalidraw\/[^)]*\)(?:\s*format\([^)]*\))?/gu;
const NativeFontFace = window.FontFace;
class LocalFontFace extends NativeFontFace {
  constructor(family: string, source: string | BufferSource, descriptors?: FontFaceDescriptors) {
    super(family, typeof source === 'string' ? source.replace(cdnSource, '') : source, descriptors);
  }
}
window.FontFace = LocalFontFace;

export {};
