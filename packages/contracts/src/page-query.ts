/**
 * The query names and values each page reads from its own address. One list for both checks on a page the assistant
 * opens: main's page opener and the window that shows it. A name that is not listed is refused.
 */
import { z } from 'zod';
import { fileItemKey } from './files.ts';
import { pluginId } from './plugin-id.ts';
import { needsYouView, taskOpenInput } from './task-location.ts';
import { taskStatus } from './tasks.ts';
import { readWorkspaceContext, sectionsFor } from './workspace-context.ts';

/** A closed set of values, or a check for an id, date or number. */
export type PageQueryRule = readonly string[] | ((value: string) => boolean);
export type PageQueryRules = Readonly<Record<string, PageQueryRule>>;

/** A record id, or the slug the app shows in its place. */
const address = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value) && value.length <= 512;
const fileAddress = (value: string) => fileItemKey.safeParse(value).success || /^(library|office|deck|page):[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
const date = (value: string) => z.iso.date().safeParse(value).success;
const eventKey = (value: string) => value.length > 0 && value.length <= 519;
const positive = (value: string) => /^[1-9]\d{0,9}$/u.test(value);
// Notification and template ids come from their sources, so they may hold a source prefix.
const sourceId = (value: string) => /^[\w.:/-]{1,200}$/u.test(value) && !value.includes('..');

/** Shared by All Tasks and each task type's page. */
const taskRules = { task: address, status: taskStatus.options, layout: taskOpenInput.shape.layout.unwrap().options, offset: positive };
const panels = taskOpenInput.shape.panel.unwrap().options;

const pages: Readonly<Record<string, PageQueryRules>> = {
  tasks: { ...taskRules, view: [needsYouView], queue: ['phone'], phoneRun: address, panel: panels, sticky: address,
    type: (value) => pluginId.safeParse(value).success },
  folders: { folder: address, item: fileAddress, all: ['1'], tab: ['viewer', 'add'] },
  calendar: { date, event: eventKey },
  'office-docs': { id: address },
  'office-sheets': { id: address },
  views: { view: address, row: address },
  custom: { view: address, catalog: ['1'], template: sourceId },
  playground: { chart: address },
  memory: { id: address },
  learning: { item: address },
  chat: { conversation: address, message: address, approval: address },
  dashboard: { notification: sourceId },
  schedules: { run: address },
  'action-items': { item: address, view: ['evidence', 'details'] },
};

export function pageQueryRules(route: string): PageQueryRules {
  // A type's own page has no Stickies board and no Needs you tab.
  if (route.startsWith('tasks-')) return { ...taskRules, panel: panels.filter((panel) => panel !== 'stickies') };
  const name = route === 'files' ? 'folders' : route;
  const sections = sectionsFor(readWorkspaceContext('#/' + name)?.page ?? 'chat');
  return { ...(sections.length ? { tab: sections } : {}), ...(Object.hasOwn(pages, name) ? pages[name] : {}) };
}

export function pageQueryAllows(route: string, name: string, value: string) {
  const rules = pageQueryRules(route);
  if (!Object.hasOwn(rules, name)) return false;
  const rule = rules[name]!;
  return typeof rule === 'function' ? rule(value) : rule.includes(value);
}
