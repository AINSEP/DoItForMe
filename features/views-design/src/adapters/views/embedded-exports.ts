import { pdfHtmlExporter } from '@jini-ai/file-processor/write/pdf/html';
import { bindPrint } from '@jini-ai/office/docs/print';
import { htmlRoot, word } from './embedded-documents.ts';

const print = bindPrint({ pdfHtmlExporter });

/** Jini's Word and PDF writers drop a whole `section` or `nav`, text and all, so columns and contents are unwrapped. */
function unwrapContainers(html: string) {
  const root = htmlRoot(html);
  for (const node of root.querySelectorAll('section, nav')) node.replaceWith(...node.childNodes);
  return root.innerHTML;
}

// Jini's PDF writer converts these names to ones it has no font for, but draws each with the same face as its stand-in.
const pdfNames: Record<string, string> = { 'Courier New': 'Courier', 'Times New Roman': 'Georgia' };

/** Writes each font name without quotes: Jini's Word writer takes the escaped quote itself as the font name. */
function renameFonts(html: string, rename: (name: string) => string) {
  const root = htmlRoot(html);
  for (const node of root.querySelectorAll('[style]')) {
    node.setAttribute('style', node.getAttribute('style')!.replace(/(font-family\s*:\s*)(["']?)([^;,"']+)\2/giu,
      (_match, property: string, _quote, name: string) => property + rename(name.trim())));
  }
  return root.innerHTML;
}

export async function exportDocument(html: string, title: string, format: 'docx' | 'pdf' | 'md' | 'html', loadImage: (id: string) => Promise<string | undefined>) {
  const paged = format === 'docx' || format === 'pdf';
  let body = paged ? unwrapContainers(html) : html;
  if (format === 'pdf') body = renameFonts(body, (name) => pdfNames[name] ?? name);
  if (format === 'docx') body = renameFonts(body, (name) => name);
  const source = { html: body, title, loadImage };
  // Jini's print writer keeps the original entity bytes in downloaded HTML titles.
  const file = format === 'docx' ? await word.exportDocx(source) : await print(source, format);
  return { mime: file.mimeType, bytes: file.bytes };
}
