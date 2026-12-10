import type { ViewDraft } from '@difm/contracts';

/** A built-in, read-only example view. Loading one makes an editable copy; the sample itself never changes. */
export type ViewSample = { id: string; title: string; purpose: string; draft: ViewDraft };

type Binding = ViewDraft['bindings'][number];
const onOpen = { mode: 'onOpen' } as const;
const tasks = (node: string, args: Record<string, string | string[]>): Binding => ({ node, slot: 'rows', refresh: onOpen, select: ['rows'],
  source: { kind: 'query', command: 'tasks.list', args: { status: 'open', sort: 'due-asc', format: 'table', ...args } } });

export const viewSamples: readonly ViewSample[] = [
  { id: 'tasks-this-week', title: 'Tasks due this week', purpose: 'Every open task due this week, soonest first.',
    draft: { spec: { title: 'Tasks due this week', root: 'week', nodes: [
      { id: 'week', component: 'DataTable', props: { title: 'Due this week', columns: ['Task', 'Due date', 'Status'] } },
    ] }, bindings: [tasks('week', { due: 'this-week', fields: ['title', 'due-date', 'status'] })], params: {} } },
  { id: 'today', title: 'Today at a glance', purpose: "Today's calendar next to the tasks due today.",
    draft: { spec: { title: 'Today at a glance', root: 'page', nodes: [
      { id: 'page', component: 'Stack', props: { direction: 'vertical' }, children: ['events', 'due'] },
      { id: 'events', component: 'DataTable', props: { title: "Today's calendar", columns: ['Event', 'Start', 'End', 'Location'] } },
      { id: 'due', component: 'DataTable', props: { title: 'Due today', columns: ['Task', 'Due date'] } },
    ] }, bindings: [
      { node: 'events', slot: 'rows', source: { kind: 'query', command: 'calendar.today', args: {} }, refresh: onOpen, select: ['rows'] },
      tasks('due', { due: 'today', fields: ['title', 'due-date'] }),
    ], params: {} } },
  { id: 'overdue', title: 'Overdue tasks', purpose: 'Open tasks past their due date, so nothing slips.',
    draft: { spec: { title: 'Overdue tasks', root: 'late', nodes: [
      { id: 'late', component: 'DataTable', props: { title: 'Overdue', columns: ['Task', 'Due date', 'Priority'] } },
    ] }, bindings: [tasks('late', { due: 'overdue', fields: ['title', 'due-date', 'priority'] })], params: {} } },
  { id: 'weekly-review', title: 'Weekly review checklist', purpose: 'A short checklist you tick through every Friday.',
    draft: { spec: { title: 'Weekly review', root: 'page', nodes: [
      { id: 'page', component: 'Stack', props: { direction: 'vertical' }, children: ['intro', 'steps'] },
      { id: 'intro', component: 'Markdown', props: { text: 'Fifteen minutes to close the week and plan the next one.' } },
      { id: 'steps', component: 'Checklist', props: { items: [
        { label: 'Clear the task inbox', checked: false },
        { label: 'Check overdue tasks', checked: false },
        { label: "Look over next week's calendar", checked: false },
        { label: 'Pick the three priorities for next week', checked: false },
      ] } },
    ] }, bindings: [], params: {} } },
];

export function viewSample(id: string) {
  const sample = viewSamples.find((item) => item.id === id);
  if (!sample) throw new Error(`Unknown view sample "${id}". List samples with view.samples.list.`);
  return sample;
}
