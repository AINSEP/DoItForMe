import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSkillDocument } from '../core/skill-document.ts';

test('reads a skill file\'s description and leaves only its text to render', () => {
  assert.deepEqual(parseSkillDocument('---\nname: a\ndescription: "Plans a rota."\n---\n# Rota\n'), { description: 'Plans a rota.', body: '# Rota\n' });
  assert.equal(parseSkillDocument('---\ndescription: >-\n  Plans the\n  ferry rota.\nname: a\n---\nText').description, 'Plans the ferry rota.');
  assert.deepEqual(parseSkillDocument('# No frontmatter'), { description: '', body: '# No frontmatter' });
});
