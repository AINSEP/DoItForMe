import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restartsMain } from '../../scripts/dev-restart.ts';

const restart = [
  'apps/desktop/src/main/index.ts', 'apps/desktop/src/preload/preload.cts', 'apps/desktop/src/contracts/channels.ts',
  'apps/desktop/src/features/page-check/contracts/index.ts', 'apps/desktop/src/plugin-hosts/web-search.mjs',
  'packages/contracts/src/index.ts', 'packages/contracts/package.json', 'packages/pdf/assets/signature-fonts/allura.ttf',
  'features/tasks/src/core/index.ts', 'features/tasks/src/core/defaults.json', 'features/tasks/src/core/prompts/plan.md',
  'features/tasks/tsconfig.build.json',
  'plugins/agent/gmail/plugin.json', 'plugins/agent/gmail/server.mts', 'plugins/agent/gmail/skills/triage/SKILL.md',
  'plugins/agent/skill-sources/hermes/pdf/SKILL.md', 'plugins/agent/workspace-starter/ui/board.tsx',
  'apps/chrome-extension/content.js', 'apps/chrome-extension/popup.css', 'apps/chrome-native-host/host.mjs',
  'apps/desktop/scripts/bundle-agent-plugins.ts',
  'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', '.npmrc',
  'apps/desktop/package.json', 'apps/desktop/tsconfig.main.json',
];

const keepRunning = [
  'apps/desktop/src/renderer/app.tsx', 'apps/desktop/src/features/first-call/renderer/index.ts',
  'features/tasks/src/react/board/task-table.ts', 'features/tasks/src/react/board/tasks.css',
  'plugins/agent/meetings/src/react/RecordingDialog.tsx', 'packages/ui/src/react/button.tsx',
  'apps/desktop/src/main/index.test.ts', 'features/chat/src/core/thread.spec.tsx', 'packages/memory/test/memory.test.ts',
  'packages/pdf/fixtures/generate.mjs', 'apps/desktop/src/plugin-hosts/web-search.test.mjs',
  'README.md', 'features/tasks/README.md', 'plugins/agent/computer-use/README.md', 'features/tasks/NOTES.md',
  'plugins/agent/computer-use/LICENSE-Cua.txt', 'plugins/README.md', 'features/tasks/src/core/.index.ts.swp',
  'packages/contracts/dist/index.js', 'packages/contracts/tsconfig.tsbuildinfo', 'apps/desktop/.dev-app/build/x.json',
  'features/tasks/node_modules/zod/index.js',
];

for (const [expected, files] of [[true, restart], [false, keepRunning]] as const) {
  test(`${expected ? 'main-process' : 'interface, test and documentation'} files ${expected ? '' : 'do not '}restart Electron`, () => {
    for (const file of files) {
      assert.equal(restartsMain(file), expected, file);
      assert.equal(restartsMain(file.replaceAll('/', '\\')), expected, `Windows: ${file}`);
    }
  });
}
