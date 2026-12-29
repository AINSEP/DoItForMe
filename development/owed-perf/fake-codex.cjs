// The test prepends a shebang and the absolute path to its private launch log.
// It also says whether this Codex has `app-server`.
const { appendFileSync, existsSync, readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const args = process.argv.slice(2);
const exec = args.indexOf('exec');
const resume = exec !== -1 && args[exec + 1] === 'resume';
const thread = exec !== -1 && args.includes('--json') && !args.includes('--help')
  ? (resume ? args.at(args.at(-1) === '-' ? -2 : -1) : randomUUID()) : undefined;
appendFileSync(record, JSON.stringify({ mode: thread ? (resume ? 'resume' : 'create') : args.slice(0, 2).join(' '), pid: process.pid, thread, at: Date.now() }) + '\n');
if (args.includes('--version')) console.log('codex-cli 0.150.0');
else if (args[0] === 'debug' && args[1] === 'models') console.log(JSON.stringify({ models: [{ slug: 'owed-fixture', display_name: 'Fixture' }] }));
else if (args[0] === 'login') console.log('Logged in using ChatGPT');
else if (args[0] === 'app-server' && appServer) serve();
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

// A run with Full CLI access talks to `codex app-server` instead: one JSON request or notification a line.
function serve() {
  const send = (frame) => console.log(JSON.stringify(frame));
  const rolloutOf = (id) => join(process.env.CODEX_HOME, 'sessions', `rollout-${id}.jsonl`);
  const openThread = (method, params) => {
    const resumed = method === 'thread/resume';
    const id = resumed ? params.threadId : randomUUID();
    if (resumed && (!existsSync(rolloutOf(id)) || !readFileSync(join(process.env.CODEX_HOME, 'config.toml'), 'utf8').includes('sqlite_home'))) {
      throw new Error('The previous rollout or app-owned index is not available');
    }
    appendFileSync(record, JSON.stringify({ mode: resumed ? 'resume' : 'create', pid: process.pid, thread: id, at: Date.now() }) + '\n');
    return { thread: { id }, approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } };
  };
  const runTurn = (request, { threadId }) => {
    const turn = { id: randomUUID() };
    appendFileSync(rolloutOf(threadId), '{}\n');
    send({ id: request, result: { turn } });
    const notify = (method, params) => send({ method, params: { threadId, turnId: turn.id, ...params } });
    notify('turn/started', { turn });
    notify('item/completed', { item: { id: 'fixture-message', type: 'agentMessage', text: 'Synthetic reply.' } });
    notify('turn/completed', { turn: { ...turn, status: 'completed' } });
  };
  createInterface({ input: process.stdin }).on('line', (line) => {
    const { id, method, params } = JSON.parse(line);
    if (id === undefined) return;
    if (method === 'thread/start' || method === 'thread/resume') send({ id, result: openThread(method, params) });
    else if (method === 'turn/start') runTurn(id, params);
    else send({ id, result: {} });
  });
}
