import { z } from 'zod';
import { CommandRefusal, StaleInverseError } from '@difm/commands';
import { examplePageId, examplePages, pageExamples, type ExamplePage } from '../../contracts/page-examples.ts';
import { displaySettings } from '../../contracts/app-data.ts';
import type { AppValues } from '../app-values.ts';
import { jsonOutput } from './actions.ts';
import { command, type DesktopRegistry } from './service.ts';

const key = 'examplesShown';
const pageInput = z.string().min(1).max(100).describe('Page ID from navigation.list, such as memory, action-items, tasks-to-do or schedules.');
const notData = 'Built-in sample items that teach what the page holds. They are not the user\'s data: never present them as real records or act on them.';

function knownPage(page: string): ExamplePage {
  const id = examplePageId(page);
  if (!id) throw new CommandRefusal('INPUT', `Page "${page}" has no examples. Call examples.list without a page to see which pages do.`);
  return id;
}

function describePage(page: ExamplePage, shown: Record<string, boolean>) {
  const { caption, items } = pageExamples(page)!;
  return { page, caption, shown: shown[page] === true, examplesNotUserData: notData, items: items.map(({ title, note, prompt }) => ({ title, note, request: prompt })) };
}

/** examples.list and examples.show: the AI side of the "Show examples" lightbulb on page headings. */
export function registerExampleCommands({ registry, values, changed }: { registry: DesktopRegistry; values: AppValues; changed: () => void }) {
  const shown = () => displaySettings.shape.examplesShown.parse(values.read({ key })) ?? {};
  registry.register(command({ output: jsonOutput, id: 'examples.list', risk: 'read', background: true,
    description: 'Read a page\'s one-line caption and built-in labeled examples, or list every page that provides examples.\nUse when: explaining what a workspace page or item kind holds (such as "what is an action item?" with page "action-items"), or checking which pages currently show examples.\nDon\'t use when: toggling whether examples are visible under a page heading — use examples.show instead; reading the user\'s real records — use the domain list/search tool instead.\nArguments: optional page (page ID from navigation.list such as memory, action-items, tasks-to-do, or schedules; omit to list all pages that have examples).\nReturns: when page is given, { page, caption, shown, examplesNotUserData, items: [{ title, note, request }] }; when page is omitted, { examplesNotUserData, pages: [{ page, caption, shown }] }. Examples are samples, never user data.\nSide effects: none (read-only); does NOT create records or change display preferences.\nFails when: page is empty/too long or unknown keys are passed (INPUT), or the given page ID has no built-in examples (INPUT).\nKeywords: page examples, sample prompts, explain page. Example requests: "What is an action item in this app?"; "Which pages have built-in examples?".',
    input: z.object({ page: pageInput.optional() }).strict(),
    apply: ({ page }) => {
      const current = shown();
      if (page) return describePage(knownPage(page), current);
      return { examplesNotUserData: notData, pages: examplePages.map((id) => ({ page: id, caption: pageExamples(id)!.caption, shown: current[id] === true })) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'examples.show', risk: 'local-reversible', background: true,
    description: 'Show or hide the built-in labeled examples under a workspace page\'s heading.\nUse when: the user asks to turn example cards on or off for a specific page (equivalent to the heading lightbulb toggle).\nDon\'t use when: reading what examples a page has — use examples.list instead; changing other display preferences — use settings.set instead.\nArguments: page (required supported page ID from examples.list) and shown (required boolean: true to show, false to hide).\nReturns: object with page (canonical ExamplePage ID) and shown (boolean).\nSide effects: merges { [page]: shown } into the examplesShown app preference and emits APP_DATA_CHANNELS.changed (undoable); does NOT create or delete any user items.\nFails when: page is unsupported or shown is not a boolean (INPUT), or an undo is in progress (BUSY).\nKeywords: show page examples, hide examples, toggle lightbulb examples. Example requests: "Hide the examples on the Memory page"; "Show examples on Action Items".',
    input: z.object({ page: pageInput, shown: z.boolean() }).strict(),
    inverse: ({ page }) => {
      const id = knownPage(page);
      const previous = values.read({ key });
      return (expected) => () => {
        if (shown()[id] !== (expected as { shown: boolean }).shown) throw new StaleInverseError('The examples setting changed.');
        values.restore({ entries: [[key, previous]] });
        changed();
      };
    },
    apply: ({ page, shown: on }) => {
      const id = knownPage(page);
      values.setAll({ entries: [[key, { ...shown(), [id]: on }]] });
      changed();
      return { page: id, shown: on };
    } }));
}
