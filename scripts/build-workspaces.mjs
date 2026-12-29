// Builds the workspace packages the apps import. Several package scripts call this so that each
// works on its own; a CI job that has already built them sets DIFM_WORKSPACES_BUILT=1 to reuse that build.
import { spawnSync } from 'node:child_process';

if (process.env.DIFM_WORKSPACES_BUILT === '1') {
  console.log('Workspaces were already built in this job (DIFM_WORKSPACES_BUILT=1); reusing that build.');
} else {
  // A later step reads what an earlier one emits, so the first failure ends the build.
  for (const command of [
    'pnpm --no-bail --filter @difm/memory --filter @difm/mcp-oauth --filter @difm/scheduler --filter @difm/pdf --filter @difm/sheets run build',
    'tsrs -b tsconfig.workspaces.json',
    'node development/scripts/copy-feature-assets.mjs',
  ]) {
    const result = spawnSync(command, { shell: true, stdio: 'inherit' });
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      break;
    }
  }
}
