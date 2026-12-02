import { frameSizes, type DesignScreen } from '../../../contracts/design.ts';

// No base-uri: a srcdoc frame inherits the app's base URL, which base-uri 'none' reports as a violation. The
// sanitizer strips <base>, and default-src 'none' already keeps the screen offline.
const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; form-action \'none\'">';
const reset = '<style>html,body{margin:0;min-height:100%;-webkit-font-smoothing:antialiased}::-webkit-scrollbar{display:none}</style>';

export function withAssets(html: string, assets: ReadonlyMap<string, string>) {
  return html.replace(/asset:([0-9a-f-]{36})/giu, (token, id: string) => assets.get(id.toLowerCase()) ?? token);
}

/** Screens are offline, script-free documents: sandboxed without scripts or same-origin access. */
export function screenDocument(screen: Pick<DesignScreen, 'html' | 'css' | 'frame'>, assets: ReadonlyMap<string, string>) {
  const { width } = frameSizes[screen.frame];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${policy}<meta name="viewport" content="width=${width}">` +
    `<style>${screen.css}</style>${reset}</head><body>${withAssets(screen.html, assets)}</body></html>`;
}
