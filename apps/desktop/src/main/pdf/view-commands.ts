import type { PdfLayoutText, PdfSigningRect } from '@difm/pdf';
import { z } from 'zod';
import { selectedPdfSigner } from '../../contracts/pdf-signing.ts';
import { initialPdfView, pdfSigningPanels, type PdfFindMatch, type PdfViewState } from '../../contracts/pdf.ts';
import { jsonOutput, command } from '../commands/actions.ts';
import type { CommandCaller } from '../commands/service.ts';
import { pdfFileInput } from './schemas.ts';
import type { PdfSigningCommands } from './signing-commands.ts';

const page = z.number().int().positive();
const findInput = pdfFileInput.extend({
  query: z.string().trim().max(240).optional(),
  pages: z.array(page).min(1).max(1000).optional().describe('One-based page numbers. Omit to search the document.'),
  includeLines: z.boolean().optional().describe('Include underscore blanks and horizontal rules. Defaults to true.'),
});
const viewInput = pdfFileInput.extend({
  page: page.optional(),
  zoom: z.number().int().min(50).max(250).optional().describe('Zoom percentage relative to fit-to-width.'),
  panel: z.enum(pdfSigningPanels).optional(),
  guided: z.boolean().optional().describe('Enter or exit guided signing without applying any values.'),
  findOpen: z.boolean().optional(),
  focusedFieldId: z.uuid().nullable().optional().describe('Go to and focus a signing field by ID, or clear focus with null.'),
});

const normalize = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').toLowerCase();

function surroundingBounds(runs: PdfSigningRect[]): PdfSigningRect {
  const x = Math.min(...runs.map((run) => run.x));
  const y = Math.min(...runs.map((run) => run.y));
  return { x, y, width: Math.max(...runs.map((run) => run.x + run.width)) - x,
    height: Math.max(...runs.map((run) => run.y + run.height)) - y };
}

function indexRuns(runs: readonly PdfLayoutText[]) {
  let text = '';
  const positions = runs.map((run) => {
    const start = text.length + 1;
    text += ' ' + normalize(run.text);
    return { start, end: text.length, run };
  });
  return { positions, text };
}

function matchingRuns(runs: readonly PdfLayoutText[], query: string) {
  if (!query) return runs.map(({ text, ...bounds }) => ({ text, bounds }));
  const { text, positions } = indexRuns(runs);
  const matches = [];
  let cursor = 0;
  for (let start = text.indexOf(query); start >= 0; start = text.indexOf(query, start + query.length)) {
    while (positions[cursor]!.end <= start) cursor++;
    const selected = [];
    for (let index = cursor; positions[index] && positions[index]!.start < start + query.length; index++) selected.push(positions[index]!.run);
    matches.push({ text: selected.map((run) => run.text).join(' '), bounds: surroundingBounds(selected) });
  }
  return matches;
}

function registerFind({ registry, signing, requireAccess }: PdfSigningCommands) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.find_text', input: findInput, risk: 'read',
    description: 'Find text runs, underscore blanks and horizontal rules in a PDF. Query matches text case-insensitively; omit it for all text. Lines are returned independently of the query. Bounds are fractions of the rotated page from the top-left. To position a field on a line, use y = bounds.y minus field height.',
    apply: async ({ id, query, pages, includeLines }, caller) => {
      requireAccess(id, caller);
      const layout = await signing.layout({ id, pages, includeRules: includeLines });
      requireAccess(id, caller);
      return layout.flatMap(({ page, text, lines }): PdfFindMatch[] => [
        ...matchingRuns(text, normalize(query ?? '')).map((match) => ({ page, ...match, source: 'text' as const })),
        ...(includeLines === false ? [] : lines.map(({ source, near, blank, x, y, width }) => ({
          page, text: blank ?? '', source, near, bounds: { x, y, width, height: 0 },
        }))),
      ]);
    },
  }));
}

function createViews(changed: () => void) {
  const views = new Map<string, PdfViewState>();
  const read = (id: string) => views.get(id) ?? initialPdfView;
  const update = (id: string, changes: Partial<PdfViewState>) => {
    const view = { ...read(id), ...changes };
    if (!views.has(id) && views.size >= 64) views.delete(views.keys().next().value!);
    views.set(id, view);
    changed();
    return view;
  };
  return { read, update };
}

export function registerPdfViewCommands(ports: PdfSigningCommands & {
  show: (caller: CommandCaller, page: string) => void; changed: () => void;
}) {
  const { registry, signing, requireAccess, show, changed } = ports;
  const { read, update } = createViews(changed);
  registerFind(ports);
  registry.register(command({ output: jsonOutput,
    id: 'pdf.view_state', input: pdfFileInput, risk: 'read',
    description: 'Read the current PDF page, zoom, signing tab, Find visibility and guided signing mode.',
    apply: ({ id }, caller) => { requireAccess(id, caller); return read(id); },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.set_view', input: viewInput, risk: 'local-reversible',
    description: 'Change the page, zoom, signing tab, Find visibility or guided signing mode in an open PDF viewer. Use pdf.find_text to find matching pages.',
    apply: async ({ id, ...changes }, caller) => {
      requireAccess(id, caller);
      if (changes.focusedFieldId) {
        const field = signing.state({ id }).draft.fields.find(({ id }) => id === changes.focusedFieldId);
        if (!field) throw new Error('The signing field was removed.');
        changes.page = field.page;
      }
      if (changes.page !== undefined) {
        const count = await signing.pageCount(id);
        requireAccess(id, caller);
        if (count && changes.page > count) throw new Error('The PDF page is unavailable.');
      }
      const leaving = changes.guided === false && read(id).guided;
      const view = update(id, changes);
      if (leaving) show(caller, `pdfs/${id}`);
      return view;
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.start_signing', input: pdfFileInput, risk: 'local-reversible',
    description: 'Open a PDF on its signing route with the Sign tab and guided signing ready for the user.',
    apply: ({ id }, caller) => {
      requireAccess(id, caller);
      const { draft } = signing.state({ id });
      const signer = selectedPdfSigner(draft);
      const guided = !draft.signedCopy && draft.fields.some((field) => !field.value && field.signer === signer);
      const view = update(id, { panel: 'sign', guided, focusedFieldId: null });
      show(caller, `pdfs/${id}/sign`);
      return view;
    },
  }));
}
