import assert from 'node:assert/strict';
import test from 'node:test';
import { openPresentations, presentationNotes } from '../react/slides/presentation-import.js';

test('one bad presentation does not block the others, and omitted content is reported', async () => {
  const outcome = await openPresentations({
    drop: async (file) => ({ imported: 1, failed: [], ids: [file.name] }),
    importDeck: async (source) => {
      if (source === 'LIB:Broken.pptx') throw new Error('This presentation has no slides.');
      return { id: source, omitted: 2 } as never;
    },
    describe: ({ error }) => (error as Error).message,
  }, [new File([], 'Broken.pptx'), new File([], 'Plan.pptx')]);
  assert.equal(outcome.result.imported, 2);
  assert.deepEqual(outcome.decks.map(({ id }) => id), ['LIB:Plan.pptx']);
  const t = (text: string, values: Record<string, unknown> = {}) =>
    text.replace(/\{(\w+)\}/gu, (_match, key: string) => String(values[key]));
  assert.deepEqual(presentationNotes(outcome, { t: t as never, number: String }), [
    '2 charts, drawings or pictures could not be imported.',
    'Could not open as slides: Broken.pptx. The files are still in the Library.',
    'This presentation has no slides.',
  ]);
});
