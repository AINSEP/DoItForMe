import { blankId } from '../../adapters/pdf/signing-blanks.js';
import { CommandRefusal } from '@difm/commands';
import type { PdfField, PdfLayoutText, PdfSigningRect } from '@difm/pdf';
import { z } from 'zod';
import { selectedPdfSigner } from '@difm/contracts';
import { initialPdfView, pdfViewerTabs, viewerSheetSizing, type PdfFindMatch, type PdfViewState } from '@difm/contracts';
import { jsonOutput, command } from '../command.js';
import type { CommandCaller } from '../command.js';
import { pdfFileInput } from './schemas.js';
import type { PdfSigningCommands, PdfViews } from './command-ports.js';
import { registerSigningQuestions } from './signing-questions.js';

const page = z.number().int().positive();
const findInput = pdfFileInput.extend({
  query: z.string().trim().max(240).optional(),
  pages: z.array(page).min(1).max(1000).optional().describe('One-based page numbers. Omit to search the document.'),
  includeLines: z.boolean().optional().describe('Include underscore blanks and horizontal rules. Defaults to true.'),
});
const viewInput = pdfFileInput.extend({
  page: page.optional().describe('Scroll to this one-based page in the continuous viewer.'),
  zoom: z.number().int().min(50).max(250).optional().describe('Zoom percentage relative to fit-to-width.'),
  panel: z.enum(pdfViewerTabs).optional().describe('Switch the single bottom sheet to this tab and expand it unless panelOpen is false.'),
  panelOpen: z.boolean().optional().describe('Expand (true) or collapse (false) the single Viewer bottom sheet.'),
  sheetHeight: z.number().int().min(viewerSheetSizing.min).max(viewerSheetSizing.max).optional().describe('Remember the expanded sheet height as a percentage of the Viewer.'),
  guided: z.boolean().optional().describe('Enter or exit guided signing without applying any values.'),
  findOpen: z.boolean().optional(),
  includeCertificate: z.boolean().optional().describe('Set whether the Sign tab includes a certificate page when finishing.'),
  focusedFieldId: z.uuid().nullable().optional().describe('Go to and focus a signing field by ID, or clear focus with null.'),
  focusedFormField: z.strictObject({ name: z.string().min(1), widget: z.number().int().nonnegative() }).nullable().optional()
    .describe('Scroll to and highlight an AcroForm widget, by exact field name and zero-based index in the widgets array from pdf.inspect or pdf.signing_state.'),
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
    description: 'Find text runs, underscore blanks and horizontal rules in a PDF. Query matches text case-insensitively; omit it for all text. Lines are returned independently of the query. Bounds are fractions of the rotated page from the top-left. For a blank, use its blankId in pdf.add_field or in the placements array of pdf.fill_fields or pdf.fill_and_sign. The app aligns it to the line.',
    apply: async ({ id, query, pages, includeLines }, caller) => {
      requireAccess(id, caller);
      const layout = await signing.layout({ id, pages, includeRules: includeLines });
      requireAccess(id, caller);
      return layout.flatMap(({ page, text, lines }): PdfFindMatch[] => [
        ...matchingRuns(text, normalize(query ?? '')).map((match) => ({ page, ...match, source: 'text' as const })),
        ...(includeLines === false ? [] : lines.map((line) => ({
          page, text: line.blank ?? '', source: line.source, near: line.near, blankId: blankId(id, page, line),
          bounds: { x: line.x, y: line.y, width: line.width, height: 0 },
        }))),
      ]);
    },
  }));
}

type SheetHeight = { read(): number | undefined; write(height: number): void };
const sheetHeight = viewInput.shape.sheetHeight;

export function createViews(changed: () => void, preference?: SheetHeight): PdfViews {
  const views = new Map<string, Omit<PdfViewState, 'sheetHeight'>>();
  let height = sheetHeight.safeParse(preference?.read()).data ?? initialPdfView.sheetHeight;
  const read = (id: string): PdfViewState => ({ ...(views.get(id) ?? initialPdfView), sheetHeight: height });
  const update = (id: string, changes: Partial<PdfViewState>) => {
    const { sheetHeight: next, ...view } = { ...read(id), ...changes };
    if (next !== height) { preference?.write(next); height = next; }
    if (!views.has(id) && views.size >= 64) {
      const unused = [...views].find(([, state]) => !state.signatureRequest);
      if (unused) views.delete(unused[0]);
    }
    views.set(id, view);
    changed();
    return { ...view, sheetHeight: height };
  };
  return { read, update };
}

type ViewPorts = PdfSigningCommands & {
  show: (caller: CommandCaller, page: string) => void; changed: () => void; sheetHeight?: SheetHeight;
};
type ViewChanges = Omit<z.output<typeof viewInput>, 'id'>;

function formFieldPage(fields: readonly PdfField[], { name, widget }: NonNullable<ViewChanges['focusedFormField']>) {
  const target = fields.find((field) => field.name === name)?.widgets?.[widget];
  if (!target) throw new CommandRefusal('INPUT', 'The PDF form field is unavailable.');
  return target.page;
}

function signingFieldPage(signing: ViewPorts['signing'], id: string, fieldId: string) {
  const field = signing.state({ id }).draft.fields.find((field) => field.id === fieldId);
  if (!field) throw new CommandRefusal('INPUT', 'The signing field was removed.');
  return field.page;
}

function validatePage(page: number, count: number | null) {
  if (count && page > count) throw new CommandRefusal('INPUT', 'The PDF page is unavailable.');
}

function viewPatch(changes: ViewChanges, current: PdfViewState): Partial<PdfViewState> {
  return { ...(changes.panel && changes.panelOpen === undefined && { panelOpen: true }),
    ...(changes.page !== undefined && { pageNavigation: current.pageNavigation + 1 }),
    ...(changes.page !== undefined && changes.focusedFieldId === undefined && { focusedFieldId: null }),
    ...(changes.page !== undefined && changes.focusedFormField === undefined && { focusedFormField: null }), ...changes };
}

function registerViewState(ports: ViewPorts, { read, update }: PdfViews) {
  const { registry, signing, requireAccess, show } = ports;
  registry.register(command({ output: jsonOutput,
    id: 'pdf.view_state', input: pdfFileInput, risk: 'read',
    description: 'Read the current visible PDF page, zoom, bottom sheet tab, expansion and height, focused field, certificate preference, Find visibility and guided signing mode.',
    apply: ({ id }, caller) => { requireAccess(id, caller); return read(id); },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.set_view', input: viewInput, risk: 'local-reversible',
    description: 'Scroll to a PDF page, set zoom, expand or collapse the single Viewer bottom sheet with panelOpen, select any sheet tab with panel, resize the sheet, highlight a field, or change Find, guided signing or the certificate preference. Read pdf.view_state for the current view.',
    apply: async ({ id, ...changes }, caller) => {
      requireAccess(id, caller);
      if (changes.focusedFormField) {
        const { fields } = await signing.inspect(id);
        requireAccess(id, caller);
        changes.page = formFieldPage(fields, changes.focusedFormField);
        changes.focusedFieldId = null;
      } else if (changes.focusedFieldId) {
        changes.page = signingFieldPage(signing, id, changes.focusedFieldId);
        changes.focusedFormField = null;
      }
      if (changes.page !== undefined) {
        const count = await signing.pageCount(id);
        requireAccess(id, caller);
        validatePage(changes.page, count);
      }
      const current = read(id);
      const leaving = changes.guided === false && current.guided;
      const view = update(id, viewPatch(changes, current));
      if (leaving) show(caller, `pdfs/${id}`);
      return view;
    },
  }));
}

function registerViewNavigation({ registry, signing, requireAccess, show }: ViewPorts, { read, update }: PdfViews) {
  registry.register(command({ output: jsonOutput,
    id: 'pdf.observe_page', input: pdfFileInput.extend({ page, pageNavigation: z.number().int().nonnegative() }), risk: 'read', uiOnly: true,
    description: 'Synchronize the PDF view with the visible page during manual scrolling, without changing document revisions.',
    apply: async ({ id, page, pageNavigation }, caller) => {
      requireAccess(id, caller);
      const count = await signing.pageCount(id);
      requireAccess(id, caller);
      const current = read(id);
      if (current.pageNavigation !== pageNavigation || current.page === page || (count && page > count)) return current;
      return update(id, { page, focusedFieldId: null, focusedFormField: null });
    },
  }));
  registry.register(command({ output: jsonOutput,
    id: 'pdf.start_signing', input: pdfFileInput, risk: 'local-reversible',
    description: 'Open guided manual signing when the user asks to sign themselves. For requests to fill or sign for the user, read pdf.signing_state and use the signing draft batch commands.',
    apply: ({ id }, caller) => {
      requireAccess(id, caller);
      const { draft } = signing.state({ id });
      const signer = selectedPdfSigner(draft);
      const guided = !draft.signedCopy && draft.fields.some((field) => !field.value && field.signer === signer);
      const view = update(id, { panel: 'sign', panelOpen: true, guided, focusedFieldId: null });
      show(caller, `pdfs/${id}/sign`);
      return view;
    },
  }));
}

export function registerPdfViewCommands(ports: ViewPorts) {
  const views = createViews(ports.changed, ports.sheetHeight);
  registerFind(ports);
  registerSigningQuestions({ ...ports, views });
  registerViewState(ports, views);
  registerViewNavigation(ports, views);
}
