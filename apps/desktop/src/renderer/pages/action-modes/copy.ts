import type { ActionMode } from '../../../contracts/action-modes.ts';

export const modeCopy = {
  plugin: { title: 'Plugin and app tools', example: 'Use a connected app directly, for example to look up your calendar.' },
  'browser-tab': { title: 'Browser tab', example: 'Read a Chrome tab you share or fill a draft on that site.' },
  'isolated-browser': { title: 'Isolated browser', example: 'Compare pages across approved sites in a separate Chromium window with a fresh profile.' },
  computer: { title: 'Computer control', example: 'Work in an approved desktop app, for example to fill a draft in a native window.' },
} as const satisfies Record<ActionMode, { title: string; example: string }>;

export const bannerCopy = {
  'browser-tab': 'AI is using this tab',
  'isolated-browser': 'AI is browsing in a separate window',
  computer: 'AI is controlling your computer',
} as const;
