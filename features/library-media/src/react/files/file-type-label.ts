/** Friendly English type names for common MIME types; the renderer translates them (see files-i18n.ts). */
const labels: Readonly<Record<string, string>> = {
  'application/pdf': 'PDF document',
  'image/png': 'PNG image', 'image/jpeg': 'JPEG image', 'image/gif': 'GIF image', 'image/webp': 'WebP image',
  'image/svg+xml': 'SVG image', 'image/heic': 'HEIC image',
  'text/plain': 'Plain text', 'text/markdown': 'Markdown document', 'text/html': 'Web page',
  'text/csv': 'CSV spreadsheet', 'application/json': 'JSON data',
  'application/msword': 'Word document',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word document',
  'application/vnd.ms-excel': 'Excel spreadsheet',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel spreadsheet',
  'application/vnd.ms-powerpoint': 'PowerPoint presentation',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint presentation',
  'application/zip': 'ZIP archive',
  'audio/mpeg': 'MP3 audio', 'audio/wav': 'WAV audio', 'audio/mp4': 'M4A audio',
  'video/mp4': 'MP4 video', 'video/quicktime': 'QuickTime video', 'video/webm': 'WebM video',
};

/** The friendly English label for a file, or `undefined` when the MIME type has no friendly name (use the kind then). */
export function fileTypeLabel(mime: string | undefined): string | undefined {
  return mime ? labels[mime.split(';')[0]?.trim().toLowerCase() ?? ''] : undefined;
}
