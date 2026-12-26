import { pdfHtmlExporter } from '@jini-ai/file-processor/write/pdf/html';
import { bindPrint } from '@jini-ai/office/docs/print';
import { word } from './embedded-documents.ts';

const print = bindPrint({ pdfHtmlExporter });

// Jini's Word and PDF writers keep the text of a `section` or `nav`, so columns and contents are passed through.

// Jini's PDF writer resolves font names with spaces itself, including Courier New and Times New Roman.

/** Forward quoted font names intact so Jini's Word writer can resolve them. */
export async function exportDocument(html: string, title: string, format: 'docx' | 'pdf' | 'md' | 'html', loadImage: (id: string) => Promise<string | undefined>) {
  const source = { html, title, loadImage };
  // Jini's print writer keeps the original entity bytes in downloaded HTML titles.
  const file = format === 'docx' ? await word.exportDocx(source) : await print(source, format);
  return { mime: file.mimeType, bytes: file.bytes };
}
