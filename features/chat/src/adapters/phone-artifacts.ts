import type { PhoneArtifactSlot, PhoneAttachment } from '@difm/contracts';
import { ToolInputError } from '@jini-ai/core';
import type { z } from 'zod';
import { phoneArtifactInput } from '../tools/phone-artifact.js';
import { phoneText } from './phone-reviews.js';
import type { PhoneRunStore } from './phone-run-store.js';

const maxBytes = 250 * 1024;
const maxFiles = 6;
// Keep the SVG serialization stable at the PNG export boundary.
function chartText(value: string) {
  return phoneText(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function chart(png: PhoneArtifactSlot['png'], { title, bars }: Extract<z.output<typeof phoneArtifactInput>, { format: 'png' }>) {
  const height = 72 + bars.length * 34;
  const maximum = Math.max(1, ...bars.map(({ value }) => value));
  const rows = bars.map(({ label, value }, i) => {
    const y = 56 + i * 34;
    const width = value / maximum * 330;
    return `<text x="18" y="${y + 15}">${chartText(label)}</text><rect x="260" y="${y}" width="${width}" height="21" rx="3" fill="#315f9d"/><text x="600" y="${y + 15}">${value}</text>`;
  });
  return png(`<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${height}">
    <rect width="760" height="${height}" fill="#fff"/><g fill="#18283b" font-family="sans-serif" font-size="13">
    <text x="18" y="30" font-size="18">${chartText(title)}</text>${rows.join('')}</g></svg>`);
}

function csvCell(value: string) {
  const text = phoneText(value);
  const safe = /^\s*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function artifactBytes(slot: PhoneArtifactSlot, input: z.output<typeof phoneArtifactInput>) {
  if (input.format === 'pdf') return slot.pdf(phoneText(input.text));
  if (input.format === 'png') return chart(slot.png, input);
  return Buffer.from(input.rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
}

export function bindPhoneArtifacts({ slot, store }: { slot: PhoneArtifactSlot; store: Pick<PhoneRunStore, 'files' | 'file'> }) {
  const save = async ({ id, raw, signal }: { id: string; raw: unknown; signal: AbortSignal }) => {
    const input = phoneArtifactInput.safeParse(raw);
    if (!input.success) throw new ToolInputError({ message: 'Provide a valid filename and PDF text, CSV rows, or PNG bar-chart data.' });
    const check = () => {
      signal.throwIfAborted();
      if (store.files(id).length >= maxFiles) throw new ToolInputError({ message: 'A phone run can save up to six attachments.' });
    };
    check();
    const bytes = await artifactBytes(slot, input.data);
    const { format } = input.data;
    const name = phoneText(input.data.name.replace(new RegExp(`\\.${format}$`, 'iu'), '')) + '.' + format;
    if (bytes.byteLength > maxBytes) throw new ToolInputError({ message: 'The attachment exceeds 250 KiB. Split it into smaller files.' });
    const item = await slot.save({ name, bytes, limit: maxBytes, validate: check });
    store.file(id, item.id, item.name);
    return { name: item.name };
  };
  const load = async ({ id, name }: { id: string; name: string }): Promise<PhoneAttachment | undefined> => {
    const item = slot.file(id);
    if (item?.source !== 'phone-run' || item.size > maxBytes) return;
    const data = await slot.read({ id });
    if (!data) return;
    const mime = name.endsWith('.csv') ? 'text/csv' : item.mime;
    return { name, mime, base64: Buffer.from(data).toString('base64') };
  };
  return { save, load };
}
