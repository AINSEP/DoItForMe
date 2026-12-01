import { EncryptedPDFError, PDFDict, PDFDocument, PDFForm, PDFName, PDFSignature } from 'pdf-lib';
import { unsupported, type PdfBytes, type PdfResult, type PdfStructure } from '../index.js';
import { describeField } from './pdf-lib-fields.js';

const decoder = new TextDecoder();

function readEnvelope({ bytes }: PdfBytes) {
  const header = decoder.decode(bytes.subarray(0, 1024));
  const tail = decoder.decode(bytes.subarray(Math.max(0, bytes.length - 2048)));
  const match = /startxref\s+(\d+)\s+%%EOF[\s\0]*$/u.exec(tail);
  if (!/%PDF-\d\.\d/u.test(header) || !match) return;
  return { offset: Number(match[1]) };
}

function hasEncryptionTrailer({ bytes, offset }: PdfBytes & { offset: number }) {
  const tag = decoder.decode(bytes.subarray(offset, offset + 128));
  if (/^\d+\s+\d+\s+obj\s*<</u.test(tag)) {
    const xref = decoder.decode(bytes.subarray(offset, Math.min(offset + 65536, bytes.length)));
    const dictionary = xref.split(/[\r\n]stream(?:\r\n|\r|\n)/u)[0] ?? '';
    return /\/Type\s*\/XRef\b/u.test(dictionary) && /\/Encrypt\s*(?:\d+\s+\d+\s+R\b|<<)/u.test(dictionary);
  }
  if (!/^xref\b/u.test(tag)) return false;
  const tail = decoder.decode(bytes.subarray(Math.max(offset, bytes.length - 65536)));
  const trailer = /\btrailer\s*<<([\s\S]*?)\bstartxref/u.exec(tail);
  return /\/Encrypt\s*(?:\d+\s+\d+\s+R\b|<<)/u.test(trailer?.[1] ?? '');
}

export async function loadPdf(input: PdfBytes): Promise<PdfResult<PDFDocument>> {
  const envelope = readEnvelope(input);
  if (!envelope) return unsupported({ reason: 'malformed' });
  if (hasEncryptionTrailer({ ...input, ...envelope })) return unsupported({ reason: 'encrypted' });
  try {
    const doc = await PDFDocument.load(new Uint8Array(input.bytes), { updateMetadata: false, throwOnInvalidObject: true });
    return doc.getPageCount() ? { kind: 'ok', value: doc } : unsupported({ reason: 'malformed' });
  } catch (error) {
    return unsupported({ reason: error instanceof EncryptedPDFError ? 'encrypted' : 'malformed' });
  }
}

export function documentForm({ doc }: { doc: PDFDocument }) {
  const acro = doc.catalog.getAcroForm();
  return acro ? PDFForm.of(acro, doc) : undefined;
}

function isSignature({ object }: { object: unknown }) {
  return object instanceof PDFDict && object.has(PDFName.of('ByteRange')) && object.has(PDFName.of('Contents'));
}

export function protection({ doc }: { doc: PDFDocument }) {
  const form = documentForm({ doc });
  const xfa = form?.hasXFA() ?? false;
  const perms = doc.catalog.lookup(PDFName.of('Perms'));
  const certified = perms instanceof PDFDict && ['DocMDP', 'UR', 'UR3'].some((name) => perms.has(PDFName.of(name)));
  const signed = certified || form?.getFields().some((field) =>
    field instanceof PDFSignature && isSignature({ object: field.acroField.V() }))
    || doc.context.enumerateIndirectObjects().some(([, object]) => isSignature({ object }));
  return { signed, xfa };
}

function dateValue({ read }: { read: () => Date | undefined }) {
  try { return read()?.toISOString(); } catch { return undefined; }
}

export async function inspectStructure(input: PdfBytes): Promise<PdfResult<PdfStructure>> {
  const opened = await loadPdf(input);
  if (opened.kind === 'unsupported' && opened.reason === 'encrypted') {
    return { kind: 'ok', value: { pageCount: null, metadata: {}, fields: [], encrypted: true, signed: null, xfa: null } };
  }
  if (opened.kind !== 'ok') return opened;
  const doc = opened.value;
  try {
    const flags = protection({ doc });
    return { kind: 'ok', value: {
      pageCount: doc.getPageCount(), encrypted: false, ...flags,
      fields: documentForm({ doc })?.getFields().map((field) => describeField({ field })) ?? [],
      metadata: {
        title: doc.getTitle(), author: doc.getAuthor(), subject: doc.getSubject(), keywords: doc.getKeywords(),
        creator: doc.getCreator(), producer: doc.getProducer(),
        createdAt: dateValue({ read: () => doc.getCreationDate() }),
        modifiedAt: dateValue({ read: () => doc.getModificationDate() }),
      },
    } };
  } catch {
    return unsupported({ reason: 'malformed' });
  }
}
