/** The raster types the app draws as pictures. SVG is handled apart because it is sanitized first. */
export const rasterTypes: ReadonlySet<string> = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif',
]);
