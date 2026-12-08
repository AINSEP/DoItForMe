import { createHash, randomUUID } from 'node:crypto';
import type { PdfSignatureAppearance, PdfSigningField, PdfSigningFieldInput, PdfSigningValue } from '@difm/pdf';
import { maxSigningFields, type PdfSigningChange, type PdfSigningDraft } from '@difm/contracts';

type Fill = Extract<PdfSigningChange, { action: 'apply' }>;

export function isMark(kind: PdfSigningField['kind']) {
  return kind === 'signature' || kind === 'initials';
}

export function sameSigner(first: string, second: string) {
  return first.normalize('NFC').trim() === second.normalize('NFC').trim();
}

export function appearanceKey(appearance: PdfSignatureAppearance | null) {
  return createHash('sha256').update(JSON.stringify(appearance)).digest('hex');
}

function checkPng(png: string) {
  const bytes = Buffer.from(png, 'base64');
  if (bytes.length < 33 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    || bytes.subarray(12, 16).toString('ascii') !== 'IHDR') throw new Error('Use a valid PNG signing image.');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (!width || !height || width > 900 || height > 300) throw new Error('The signing image exceeds the supported size.');
}

export function checkAppearance(appearance: PdfSignatureAppearance | null) {
  if (!appearance || appearance.kind === 'type') return;
  checkPng(appearance.signature.png);
  checkPng(appearance.initials.png);
}

/** The signer's calendar date on this computer; the stored `at` stays a UTC timestamp for the certificate. */
export function localSigningDate(at: string) {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function canUseAppearance(signer: string, appearance?: PdfSignatureAppearance | null): appearance is PdfSignatureAppearance {
  return Boolean(appearance && (!signer || sameSigner(signer, appearance.name)));
}

function markValue(signer: string, at: string, appearance?: PdfSignatureAppearance): PdfSigningValue {
  if (!canUseAppearance(signer, appearance)) throw new Error('Adopt a signature for the assigned signer first.');
  return { kind: 'mark', appearanceId: appearanceKey(appearance), at };
}

function checkboxValue(required: boolean, checked: boolean | undefined, at: string): PdfSigningValue {
  if (required && !checked) throw new Error('Select the required checkbox to continue.');
  return { kind: 'checkbox', checked: Boolean(checked), at };
}

function filledValue({ field, input, appearance, at }: {
  field: PdfSigningField; input: Fill; appearance?: PdfSignatureAppearance; at: string;
}): PdfSigningValue {
  if (isMark(field.kind)) return markValue(field.signer, at, appearance);
  if (field.kind === 'checkbox') return checkboxValue(field.required, input.checked, at);
  const text = field.kind === 'date' ? localSigningDate(at) : field.kind === 'name' ? field.signer : input.text;
  if (!text) throw new Error('Enter text for this field.');
  return { kind: 'text', text, at };
}

function replaceField(draft: PdfSigningDraft, field: PdfSigningField) {
  draft.fields = draft.fields.map((existing) => existing.id === field.id ? field : existing);
}

function applyValue(draft: PdfSigningDraft, field: PdfSigningField, change: Fill, saved: PdfSignatureAppearance | null) {
  const appearance = isMark(field.kind) ? change.appearance ?? saved ?? undefined : undefined;
  checkAppearance(appearance ?? null);
  const value = filledValue({ field, input: change, appearance, at: new Date().toISOString() });
  if (value.kind === 'mark' && appearance) draft.appearances[value.appearanceId] = appearance;
  replaceField(draft, { ...field, signer: field.signer || appearance?.name || '', value });
}

function changeField({ draft, change, saved }: {
  draft: PdfSigningDraft; change: Exclude<PdfSigningChange, { action: 'add' | 'signer' }>; saved: PdfSignatureAppearance | null;
}) {
  const field = draft.fields.find(({ id }) => id === change.fieldId);
  if (!field) throw new Error('The signing field was removed.');
  if (change.action === 'clear') return replaceField(draft, { ...field, value: undefined });
  if (field.value) throw new Error('Clear the applied value before changing this field.');
  switch (change.action) {
    case 'remove':
      draft.fields = draft.fields.filter(({ id }) => id !== field.id);
      break;
    case 'edit':
      replaceField(draft, { id: field.id, ...change.field });
      break;
    case 'apply':
      applyValue(draft, field, change, saved);
      break;
  }
}

export function updatedDraft({ current, change, saved }: { current: PdfSigningDraft; change: PdfSigningChange; saved: PdfSignatureAppearance | null }) {
  if (current.signedCopy) throw new Error('This signing draft has been finished.');
  const draft = { ...current, revision: current.revision + 1 };
  if (change.action === 'add') {
    if (current.fields.length + change.fields.length > maxSigningFields) throw new Error('A document can have up to 200 signing fields.');
    draft.fields = [...current.fields, ...change.fields.map((field) => ({ ...field, id: randomUUID() }))];
  } else if (change.action === 'signer') draft.signer = change.signer;
  else changeField({ draft, change, saved });
  const used = new Set(draft.fields.flatMap(({ value }) => value?.kind === 'mark' ? [value.appearanceId] : []));
  if (used.size > 8) throw new Error('A document can use up to eight signing appearances.');
  draft.appearances = Object.fromEntries(Object.entries(draft.appearances).filter(([id]) => used.has(id)));
  return draft;
}

export function validateNewPages(change: PdfSigningChange, pageCount: number) {
  const valid = (field: PdfSigningFieldInput) => field.page <= pageCount;
  if (change.action === 'add' && !change.fields.every(valid)) throw new Error('A signing field refers to an unavailable page.');
  if (change.action === 'edit' && !valid(change.field)) throw new Error('A signing field refers to an unavailable page.');
}
