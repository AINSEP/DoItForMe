/** Every screen a person can open needs a page in the assistant's guide, or a stated reason here. */

/** Screens that still have no guide page. Remove an entry when its page is written. */
export const screensWithoutGuide: Readonly<Record<string, string>> = {
  notes: 'A note link opens the single-note editor, which has no sidebar entry. No guide page is written for notes yet.',
};

/** Addresses that open another screen's page. */
const sameScreen: Readonly<Record<string, string>> = {
  files: 'folders', sheets: 'library', 'library-documents': 'library', 'work-inbox': 'tasks',
};

/** The guide page name for a parity route key such as `route /tasks-:type?task=:id`. */
export function screenOf(route: string) {
  const [name = ''] = route.replace(/^route \//u, '').split(/[/?]/u);
  if (!name) return 'chat';
  if (name.startsWith('tasks-')) return 'tasks';
  if (name.startsWith('view-')) return 'views';
  return sameScreen[name] ?? name;
}

export function guidePageProblems({ routes, pages, exempt = screensWithoutGuide }: {
  routes: Iterable<string>; pages: Iterable<string>; exempt?: Readonly<Record<string, string>>;
}) {
  const screens = new Set([...routes].map(screenOf));
  const written = new Set(pages);
  const missing = [...screens].filter((screen) => !written.has(screen) && !exempt[screen])
    .map((screen) => `Screen without a guide page: ${screen}`);
  const stale = Object.keys(exempt).filter((screen) => written.has(screen) || !screens.has(screen))
    .map((screen) => `Stale guide page exemption: ${screen}`);
  return [...missing, ...stale];
}
