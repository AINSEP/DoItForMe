// Runs every command even after one fails, then lists the failures and exits non-zero.
// Use this instead of chaining checks with &&, which hides every failure after the first.
import { spawnSync } from 'node:child_process';

if (process.argv.length < 3) throw new Error('Name at least one command to run.');
const failed = [];
for (const command of process.argv.slice(2)) {
  console.log(`\n== ${command}`);
  const result = spawnSync(command, { shell: true, stdio: 'inherit' });
  // Ctrl-C or a cancelled job stops the run; it is not one check failing.
  if (result.signal === 'SIGINT' || result.signal === 'SIGTERM') process.exit(1);
  if (result.status !== 0) failed.push(command);
}
if (failed.length) {
  console.error(`\n${failed.length} check(s) failed:\n${failed.map((command) => `  ${command}`).join('\n')}`);
  process.exitCode = 1;
}
