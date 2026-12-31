import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';

// Keep each invocation within a package and report failures across all of them.
// The overrides in .oxlintrc.json define the source and fixture scopes.
function check(paths) {
  const result = spawnSync('pnpm', ['exec', 'oxlint', '--quiet', '--disable-nested-config', '--', ...paths], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}

check(['apps/desktop/src', 'apps/desktop/scripts', 'apps/desktop/vite.config.mts']);
for (const root of ['packages', 'features']) {
  for (const name of readdirSync(root)) {
    const paths = ['src', 'fixtures'].map((dir) => `${root}/${name}/${dir}`).filter((dir) => existsSync(dir));
    if (paths.length) check(paths);
  }
}
