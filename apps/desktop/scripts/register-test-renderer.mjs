import { channel } from 'node:diagnostics_channel';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const styles = channel('difm.test.renderer.styles');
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
      // Layout tests need the CSS reached by real component imports. Other DOM tests skip it.
      if (styles.hasSubscribers) {
        const { source } = nextLoad(url, { ...context, format: 'css' });
        styles.publish(source.toString());
      }
      return { format: 'module', source: '', shortCircuit: true };
    }
    // Jini's navigate() makes its event with the global Event, which in a browser is the window's own.
    // Here the global is Node's and jsdom rejects it, so take the class from the window it is given.
    if (url.endsWith('/@jini-ai/admin/dist/browser/navigation.js')) {
      const loaded = nextLoad(url, context);
      return { ...loaded, source: Buffer.from(loaded.source).toString('utf8').replaceAll('new Event(', 'new (window.Event ?? Event)('), shortCircuit: true };
    }
    try {
      return nextLoad(url, context);
    } catch (error) {
      // Node 24.2's default sync load step hands CommonJS packages (js-tokens)
      // back with no source and then rejects its own result. Read the file instead.
      if (error?.code !== 'ERR_INVALID_RETURN_PROPERTY_VALUE' || !url.startsWith('file:')) throw error;
      return { format: 'commonjs', source: readFileSync(fileURLToPath(url)), shortCircuit: true };
    }
  },
});
