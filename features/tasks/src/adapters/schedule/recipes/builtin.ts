import { allowOncePromptJobs, scheduleRecipe } from '@difm/contracts';

export const builtinRecipes = [
  {
    id: 'top-stories', version: 1, title: 'Top stories', description: 'Summarize the top stories from a public site.',
    category: 'news', icon: 'newspaper-line',
    slots: [
      { key: 'site', type: 'url', required: true, label: 'Site URL' },
      { key: 'count', type: 'count', required: true, label: 'Number of stories', min: 1, max: 10, default: 3 },
      { key: 'repeat', type: 'repeat', required: true, label: 'Repeat', default: 'daily' },
      { key: 'date', type: 'date', required: false, label: 'Date' },
      { key: 'time', type: 'time', required: true, label: 'Time', default: '12:00' },
      { key: 'weekday', type: 'weekday', required: true, label: 'Weekday', default: 'fri' },
    ].filter((slot) => allowOncePromptJobs || slot.type !== 'date'),
    template: { name: 'Top stories',
      prompt: 'Open {{site}} and list the top {{count}} stories with one-line summaries and links. Read only; do not sign in, click ads, or submit forms.',
      browserAccess: 'read-only', timing: { kind: '{{repeat}}', time: '{{time}}', day: '{{weekday}}',
        ...(allowOncePromptJobs && { date: '{{date}}' }) },
    },
  },
  {
    id: 'daily-task-digest', version: 1, title: 'Daily task digest', description: 'See open, due-today and overdue tasks.',
    category: 'tasks', icon: 'task-line', slots: [{ key: 'time', type: 'time', required: true, label: 'Time', default: '08:00' }],
    template: { name: 'Daily task digest', prompt: 'Use task.list to read the task list and summarize open tasks, tasks due today, and overdue tasks. Do not change any tasks.',
      browserAccess: 'none', timing: { kind: 'daily', time: '{{time}}' } },
  },
  {
    id: 'weekly-review', version: 1, title: 'Weekly review', description: 'Review what got done and what needs attention next week.',
    category: 'tasks', icon: 'calendar-check-line', slots: [
      { key: 'weekday', type: 'weekday', required: true, label: 'Weekday', default: 'fri' },
      { key: 'time', type: 'time', required: true, label: 'Time', default: '16:00' },
    ],
    template: { name: 'Weekly review', prompt: 'Use task.list to read the task list and summarize what was done this week, what is still open or stuck, and what is due next week. Do not change any tasks.',
      browserAccess: 'none', timing: { kind: 'weekly', time: '{{time}}', day: '{{weekday}}' } },
  },
].map((recipe) => scheduleRecipe.parse(recipe));
