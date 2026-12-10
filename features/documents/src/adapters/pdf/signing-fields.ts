import { createHash, randomUUID } from 'node:crypto';
import type { PdfSignatureAppearance, PdfSigningField, PdfSigningFieldInput, PdfSigningValue } from '@difm/pdf';
import { formatPdfSigningDate, pdfSigningLabels } from '@difm/pdf';
import { maxSigningFields, type PdfSigningChange, type PdfSigningDraft } from '@difm/contracts';
import { z } from 'zod';
import type { SigningBatch } from '../../core/pdf-signing-service.js';

type Fill = Extract<PdfSigningChange, { action: 'apply' }>;
const emailAddress = z.email();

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

function checkboxValue(required: boolean, checked: boolean | undefined, at: string): Extract<PdfSigningValue, { kind: 'checkbox' }> {
  if (required && !checked) throw new Error('Select the required checkbox to continue.');
  return { kind: 'checkbox', checked: Boolean(checked), at };
}

function fieldValue(field: PdfSigningField, value: string | boolean | undefined, at: string): Exclude<PdfSigningValue, { kind: 'mark' }> {
  if (field.kind === 'checkbox') {
    if (typeof value !== 'boolean') throw new Error('Give a true or false value for the checkbox.');
    return checkboxValue(field.required, value, at);
  }
  if (typeof value !== 'string' || !value.trim()) throw new Error('Enter text for this field.');
  const text = field.kind === 'date' ? formatPdfSigningDate(value, field.dateFormat) : value;
  if (field.kind === 'email' && !emailAddress.safeParse(text).success) throw new Error('Enter a valid email address.');
  return { kind: 'text', text, at };
}

function filledValue({ field, input, appearance, at }: {
  field: PdfSigningField; input: Fill; appearance?: PdfSignatureAppearance; at: string;
}): PdfSigningValue {
  if (isMark(field.kind)) return markValue(field.signer, at, appearance);
  const value = field.kind === 'checkbox' ? Boolean(input.checked) : field.kind === 'date' ? localSigningDate(at)
    : field.kind === 'name' ? field.signer : input.text;
  return fieldValue(field, value, at);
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
  const draft = { ...current, revision: current.revision + 1, appearances: { ...current.appearances } };
  if (change.action === 'add') {
    if (current.fields.length + change.fields.length > maxSigningFields) throw new Error('A document can have up to 200 signing fields.');
    draft.fields = [...current.fields, ...change.fields.map((field) => ({ ...field, id: randomUUID() }))];
  } else if (change.action === 'signer') draft.signer = change.signer;
  else changeField({ draft, change, saved });
  return withUsedAppearances(draft);
}

function withUsedAppearances(draft: PdfSigningDraft) {
  const used = new Set(draft.fields.flatMap(({ value }) => value?.kind === 'mark' ? [value.appearanceId] : []));
  if (used.size > 8) throw new Error('A document can use up to eight signing appearances.');
  draft.appearances = Object.fromEntries(Object.entries(draft.appearances).filter(([id]) => used.has(id)));
  return draft;
}

function emptyTarget(fields: PdfSigningField[], id: string) {
  const field = fields.find((field) => field.id === id);
  if (!field) throw new Error('The signing field was removed.');
  if (field.value) throw new Error('The signing field is already completed.');
  return field;
}

export function eligibleSavedMarks(fields: PdfSigningField[], saved: PdfSignatureAppearance | null) {
  if (!saved) return [];
  // An empty assignment is not evidence of ownership on a draft with another named signer.
  const hasOtherSigner = fields.some(({ signer }) => signer && !sameSigner(signer, saved.name));
  return fields.filter((field) => !field.value && isMark(field.kind) &&
    (field.signer ? sameSigner(field.signer, saved.name) : !hasOtherSigner));
}

function reviewValue({ kind, signer, value }: PdfSigningField, appearances: PdfSigningDraft['appearances']) {
  if (!value) return;
  if (value.kind === 'text') return value.text;
  if (value.kind === 'checkbox') return value.checked ? 'Checked' : 'Unchecked';
  const mark = appearances[value.appearanceId];
  if (mark?.kind === 'type' && kind === 'initials') return `${mark.initials} (${mark.name})`;
  return `${mark?.name ?? signer} (${pdfSigningLabels[kind]})`;
}

export function signingReviewRows(draft: PdfSigningDraft, included?: ReadonlySet<string>) {
  return draft.fields.flatMap((field, index) => {
    const { id, kind, page, label } = field;
    if (included && !included.has(id)) return [];
    const value = reviewValue(field, draft.appearances);
    if (value === undefined) return [];
    return [{ label: `${label ?? pdfSigningLabels[kind]} · Page ${page} (${index + 1})`, value }];
  });
}

type FieldUpdates = Map<string, { before: PdfSigningField; after: PdfSigningField }>;

function planValues(fields: PdfSigningField[], values: SigningBatch['values'], at: string): FieldUpdates {
  const updates: FieldUpdates = new Map();
  for (const { fieldId, value } of values ?? []) {
    if (updates.has(fieldId)) throw new Error('Give only one value per signing field.');
    const before = emptyTarget(fields, fieldId);
    if (isMark(before.kind)) throw new Error('Use a saved signature or initials for this field.');
    updates.set(fieldId, { before, after: { ...before, value: fieldValue(before, value, at) } });
  }
  return updates;
}

function planMarks({ draft, saved, marks, at, updates }: {
  draft: PdfSigningDraft; saved: PdfSignatureAppearance | null; marks: SigningBatch['marks']; at: string; updates: FieldUpdates;
}) {
  const fieldId = marks?.fieldId;
  if (fieldId && !saved) throw new Error('Save a signature before applying it to a field.');
  if (!marks || !saved) return;
  const markFields = fieldId ? [emptyTarget(draft.fields, fieldId)] : eligibleSavedMarks(draft.fields, saved);
  checkAppearance(saved);
  for (const before of markFields) {
    if (!isMark(before.kind)) throw new Error('Choose a signature or initials field.');
    const value = markValue(before.signer, at, saved);
    draft.appearances[appearanceKey(saved)] = saved;
    updates.set(before.id, { before, after: { ...before, signer: before.signer || saved.name, value } });
  }
}

/** Build a single draft revision, without persisting a partial batch if any field fails validation. */
export function planSigningBatch(current: PdfSigningDraft, saved: PdfSignatureAppearance | null, batch: SigningBatch, at: string) {
  if (current.signedCopy) throw new Error('This signing draft has been finished.');
  const draft = { ...current, revision: current.revision + 1, appearances: { ...current.appearances } };
  const updates = planValues(current.fields, batch.values, at);
  planMarks({ draft, saved, marks: batch.marks, at, updates });
  draft.fields = current.fields.map((field) => updates.get(field.id)?.after ?? field);
  return { draft: withUsedAppearances(draft), updates };
}

export function undoSigningBatch(current: PdfSigningDraft, updates: ReturnType<typeof planSigningBatch>['updates']) {
  if (current.signedCopy || [...updates.values()].some(({ after }) =>
    JSON.stringify(current.fields.find(({ id }) => id === after.id)) !== JSON.stringify(after))) return;
  const fields = current.fields.map((field) => updates.get(field.id)?.before ?? field);
  return withUsedAppearances({ ...current, revision: current.revision + 1, fields });
}

export function validateNewPages(change: PdfSigningChange, pageCount: number) {
  const valid = (field: PdfSigningFieldInput) => field.page <= pageCount;
  if (change.action === 'add' && !change.fields.every(valid)) throw new Error('A signing field refers to an unavailable page.');
  if (change.action === 'edit' && !valid(change.field)) throw new Error('A signing field refers to an unavailable page.');
}
