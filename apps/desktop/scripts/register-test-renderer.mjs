import { registerHooks } from 'node:module';

const optionalLocales = new URL('../src/renderer/composition/optional-plugin-locales.ts', import.meta.url).href;

registerHooks({
  load(url, context, nextLoad) {
    // Vite resolves these two eager globs. The Node fixture imports the real catalogs directly.
    if (url === optionalLocales) {
      return { format: 'module', shortCircuit: true, source: `
        export { calendarEs } from '../../../../../plugins/agent/difm-calendar/src/react/calendar-i18n.ts';
        export { meetingEs } from '../../../../../plugins/agent/meetings/src/react/meeting-i18n.ts';
      ` };
    }
    // Node runs the DOM assertions without Vite's side-effect CSS loader.
    if (url.startsWith('file:') && new URL(url).pathname.endsWith('.css')) {
      return { format: 'module', source: '', shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
