import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

test('MCP UI client resolves its own Zod dependency to Zod 4', () => {
  const require = createRequire(import.meta.url);
  const requireFromClient = createRequire(require.resolve('@mcp-ui/client'));
  const { version } = requireFromClient('zod/package.json');
  assert.match(version, /^4\./u);
});
