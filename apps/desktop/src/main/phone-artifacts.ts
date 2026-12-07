import { chatRun, command, jsonOutput } from './commands/scoped.ts';
import { readFile } from 'node:fs/promises';
import { renderLocalSvg } from './composition/bridges/library-io.ts';
import type { ChannelAttachment } from '@difm/messaging';
import { createTextPdf } from '@difm/pdf/node';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import type { DesktopLibrary } from './composition/bridges/library-resources.ts';
import { phoneText } from './phone-reviews.ts';
import type { PhoneRunStore } from './phone-run-store.ts';

const maxBytes = 250 * 1024;
const maxFiles = 6;
const fileName = z.string().trim().regex(/^[\p{L}\p{N} ._-]{1,100}$/u);
const artifact = z.discriminatedUnion('format', [
  z.strictObject({ format: z.literal('pdf'), name: fileName, text: z.string().trim().min(1).max(20_000) }),
  z.strictObject({ format: z.literal('csv'), name: fileName, rows: z.array(z.array(z.string().max(1000)).min(1).max(30)).min(1).max(200) }),
  z.strictObject({ format: z.literal('png'), name: fileName, title: z.string().max(70),
    bars: z.array(z.strictObject({ label: z.string().min(1).max(32), value: z.number().min(0).max(1e12) })).min(1).max(12) }),
]);

function chartText(value: string) {
  return phoneText(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function chart({ title, bars }: Extract<z.output<typeof artifact>, { format: 'png' }>) {
  const height = 72 + bars.length * 34;
  const maximum = Math.max(1, ...bars.map(({ value }) => value));
  const rows = bars.map(({ label, value }, i) => {
    const y = 56 + i * 34;
    const width = value / maximum * 330;
    return `<text x="18" y="${y + 15}">${chartText(label)}</text><rect x="260" y="${y}" width="${width}" height="21" rx="3" fill="#315f9d"/><text x="600" y="${y + 15}">${value}</text>`;
  });
  return renderLocalSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="760" height="${height}">
    <rect width="760" height="${height}" fill="#fff"/><g fill="#18283b" font-family="sans-serif" font-size="13">
    <text x="18" y="30" font-size="18">${chartText(title)}</text>${rows.join('')}</g></svg>`);
}

function csvCell(value: string) {
  const text = phoneText(value);
  const safe = /^\s*[=+@-]|^[\t\r\n]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function artifactBytes(input: z.output<typeof artifact>) {
  if (input.format === 'pdf') return createTextPdf(phoneText(input.text));
  if (input.format === 'png') return chart(input);
  return Buffer.from(input.rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n');
}

export function bindPhoneArtifacts({ library, files, store }: DesktopLibrary & { store: PhoneRunStore }) {
  const save = async ({ id, raw, signal }: { id: string; raw: unknown; signal: AbortSignal }) => {
    const input = artifact.safeParse(raw);
    if (!input.success) throw new ToolInputError({ message: 'Provide a valid filename and PDF text, CSV rows, or PNG bar-chart data.' });
    const check = () => {
      signal.throwIfAborted();
      if (store.files(id).length >= maxFiles) throw new ToolInputError({ message: 'A phone run can save up to six attachments.' });
    };
    check();
    const bytes = await artifactBytes(input.data);
    const { format } = input.data;
    const name = phoneText(input.data.name.replace(new RegExp(`\\.${format}$`, 'iu'), '')) + '.' + format;
    if (bytes.byteLength > maxBytes) throw new ToolInputError({ message: 'The attachment exceeds 250 KiB. Split it into smaller files.' });
    const item = await library.save({ name, source: 'phone-run', stage: () => files.stageBytes({ name, bytes, limit: maxBytes }), validate: check });
    store.file(id, item.id, item.name);
    return { name: item.name };
  };
  const load = async ({ id, name }: { id: string; name: string }): Promise<ChannelAttachment | undefined> => {
    const item = library.get({ id });
    if (item?.source !== 'phone-run' || item.size > maxBytes) return;
    const data = await readFile(files.blobPath(item));
    const mime = name.endsWith('.csv') ? 'text/csv' : item.mime;
    return { name, mime, base64: data.toString('base64') };
  };
  const commandForRun = (runFor: (id: string) => { id: string; signal: AbortSignal } | undefined) => command({
    id: 'phone.saveAttachment', description: 'Create a result attachment for this phone task. Formats: PDF text, CSV rows, or PNG bar chart.',
    input: artifact, inputSchema: z.toJSONSchema(artifact), risk: 'local-reversible', output: jsonOutput,
    apply: (input, caller) => {
      const { runId, signal } = chatRun(caller);
      const phone = runFor(runId);
      if (!phone) throw new ToolInputError({ message: 'This tool requires a phone run.' });
      return save({ id: phone.id, raw: input, signal: AbortSignal.any([signal, phone.signal]) });
    },
  });
  return { commandForRun, load };
}
