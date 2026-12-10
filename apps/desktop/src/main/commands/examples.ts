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
    description: 'Read a page\'s one-line caption (what the page holds) and its built-in labeled examples. Use it to explain what a page or kind of item is for, for example "what is an action item?" uses page action-items. Without page, lists every page that has examples with its caption and whether examples are shown. Examples are samples, never the user\'s data; each request is the chat text a user would send to create a real one, only when they ask.',
    input: z.object({ page: pageInput.optional() }).strict(),
    apply: ({ page }) => {
      const current = shown();
      if (page) return describePage(knownPage(page), current);
      return { examplesNotUserData: notData, pages: examplePages.map((id) => ({ page: id, caption: pageExamples(id)!.caption, shown: current[id] === true })) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'examples.show', risk: 'local-reversible', background: true,
    description: 'Show or hide the labeled examples under a page\'s heading, like the lightbulb "Show examples" button. Saved per page. It never creates items.',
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
