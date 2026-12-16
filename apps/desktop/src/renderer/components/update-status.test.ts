import assert from 'node:assert/strict';
import { it } from 'node:test';
import { updateStatusText } from './update-status.ts';

type Translate = Parameters<typeof updateStatusText>[0];

const t = ((key: string, values?: { version?: string }) =>
  values?.version ? `${key} (${values.version})` : key) as unknown as Translate;

function checked(status: 'available' | 'current' | 'unpublished' | 'unavailable' | 'limited', latest: string | null = null) {
  return { status, installed: '1.2.3', latest };
}

it('shows the installed version when it is up to date', () => {
  assert.equal(updateStatusText(t, checked('current', '1.2.3'), false), 'Version {version} is up to date. (1.2.3)');
});

it('leaves an available release to the link button', () => {
  assert.equal(updateStatusText(t, checked('available', '1.4.0'), false), null);
});

it('explains missing, limited and unreachable releases', () => {
  assert.equal(updateStatusText(t, checked('unpublished'), false), 'No releases have been published yet.');
  assert.equal(updateStatusText(t, checked('limited'), false), 'GitHub is limiting requests. Try again later.');
  assert.equal(updateStatusText(t, checked('unavailable'), false), 'Could not reach the release page. Try again later.');
});

it('reports a failed check even before a result arrives', () => {
  assert.equal(updateStatusText(t, undefined, true), 'Could not reach the release page. Try again later.');
  assert.equal(updateStatusText(t, undefined, false), null);
});
