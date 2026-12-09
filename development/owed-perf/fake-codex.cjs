// The test prepends a shebang and the absolute path to its private launch log.
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { join } = require('node:path');
const args = process.argv.slice(2);
const exec = args.indexOf('exec');
const resume = exec !== -1 && args[exec + 1] === 'resume';
const thread = exec !== -1 && args.includes('--json') && !args.includes('--help')
  ? (resume ? args.at(args.at(-1) === '-' ? -2 : -1) : randomUUID()) : undefined;
appendFileSync(record, JSON.stringify({ mode: thread ? (resume ? 'resume' : 'create') : args.slice(0, 2).join(' '), pid: process.pid, thread, at: Date.now() }) + '\n');
if (args.includes('--version')) console.log('codex-cli 0.150.0');
else if (args[0] === 'debug' && args[1] === 'models') console.log(JSON.stringify({ models: [{ slug: 'owed-fixture', display_name: 'Fixture' }] }));
else if (args[0] === 'login') console.log('Logged in using ChatGPT');
else if (thread) {
  const sessions = join(process.env.CODEX_HOME, 'sessions');
  const rollout = join(sessions, `rollout-${thread}.jsonl`);
  if (resume && (!existsSync(rollout) || !readFileSync(join(process.env.CODEX_HOME, 'config.toml'), 'utf8').includes('sqlite_home'))) {
    throw new Error('The previous rollout or app-owned index is not available');
  }
  process.stdin.resume();
  process.stdin.once('end', () => {
    appendFileSync(rollout, '{}\n');
    for (const event of [
      { type: 'thread.started', thread_id: thread },
      { type: 'turn.started' },
      { type: 'item.completed', item: { id: 'fixture-message', type: 'agent_message', text: 'Synthetic reply.' } },
      { type: 'turn.completed', usage: { input_tokens: 1, output_tokens: 1 } },
    ]) console.log(JSON.stringify(event));
  });
}
