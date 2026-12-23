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

export async function exportDocument(html: string, title: string, format: 'docx' | 'pdf' | 'md' | 'html', loadImage: (id: string) => Promise<string | undefined>) {
  const paged = format === 'docx' || format === 'pdf';
  const source = { html: paged ? unwrapContainers(html) : html, title, loadImage };
  // Jini's print writer keeps the original entity bytes in downloaded HTML titles.
  const file = format === 'docx' ? await word.exportDocx(source) : await print(source, format);
  return { mime: file.mimeType, bytes: file.bytes };
}
