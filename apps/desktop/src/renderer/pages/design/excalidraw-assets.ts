declare global { interface Window { EXCALIDRAW_ASSET_PATH?: string | string[] } }

// Imported before Excalidraw: its fonts are served by the app (see vite.config.mts) instead of a CDN the CSP blocks.
window.EXCALIDRAW_ASSET_PATH = new URL('./excalidraw/', location.href.split('#')[0]).href;

export {};
