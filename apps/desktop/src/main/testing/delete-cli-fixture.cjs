// The original run-kind cases use the default delete described below. The shell cases
// supply their command in a file in the run directory. The fixture sends it without executing it.

// Synthetic Claude Code and Codex CLIs: each live turn asks to run one delete and replies with the answer it got.
// The test prepends a shebang and `const engine = 'claude' | 'codex';`. No login, network or command is involved.
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { createInterface } = require('node:readline');
const args = process.argv.slice(2);
const send = (frame) => console.log(JSON.stringify(frame));
const shellCommand = () => readFileSync('fixture-command', 'utf8');
const reply = (allowed, command) => `delete ${allowed ? 'allowed' : 'refused'}: ${command}`;
const lines = (onFrame) => createInterface({ input: process.stdin }).on('line', (line) => onFrame(JSON.parse(line)));

function claude() {
  const command = shellCommand();
  const sessionId = randomUUID();
  let ask;
  lines((frame) => {
    if (frame.type === 'control_request') {
      const added = Object.keys(frame.request.servers ?? {});
      return send({ type: 'control_response', response: { subtype: 'success', request_id: frame.request_id, response: { added, removed: [], errors: {} } } });
    }
    if (frame.type === 'control_response' && frame.response.request_id === ask) {
      const refused = frame.response.response?.hookSpecificOutput?.permissionDecision === 'deny';
      const result = reply(!refused, command);
      send({ type: 'assistant', session_id: sessionId, message: { id: randomUUID(), role: 'assistant', model: 'fixture', content: [{ type: 'text', text: result }] } });
      return send({ type: 'result', subtype: 'success', is_error: false, session_id: sessionId, result, usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
    }
    if (frame.type !== 'user') return;
    send({ ...frame, isReplay: true });
    send({ type: 'system', subtype: 'init', session_id: sessionId });
    ask = randomUUID();
    send({ type: 'control_request', request_id: ask, request: { subtype: 'hook_callback', callback_id: 'owner-turn', tool_use_id: 'delete-1',
      input: { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: process.cwd() } } });
  });
}

function codex() {
  const command = shellCommand();
  const threadId = randomUUID();
  const turnId = randomUUID();
  const notify = (method, params) => send({ method, params: { threadId, turnId, ...params } });
  lines((frame) => {
    if (frame.id === 'approval') {
      const text = reply(frame.result.decision === 'accept', command);
      notify('item/completed', { item: { id: 'message', type: 'agentMessage', text } });
      return notify('turn/completed', { turn: { id: turnId, status: 'completed' } });
    }
    const { id, method } = frame;
    if (id === undefined) return;
    if (method === 'thread/start') return send({ id, result: { thread: { id: threadId }, approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } } });
    if (method !== 'turn/start') return send({ id, result: {} });
    send({ id, result: { turn: { id: turnId } } });
    notify('turn/started', { turn: { id: turnId } });
    const item = { id: 'delete-1', type: 'commandExecution', command, cwd: process.cwd() };
    notify('item/started', { item });
    send({ id: 'approval', method: 'item/commandExecution/requestApproval', params: { threadId, turnId, itemId: item.id, command, cwd: item.cwd } });
  });
}

if (args.includes('--version')) console.log(engine === 'claude' ? '2.1.200 (Claude Code)' : 'codex-cli 0.150.0');
else if (args[0] === 'auth' || args[0] === 'login') console.log(engine === 'claude' ? '{"loggedIn":true}' : 'Logged in using ChatGPT');
else if (args[0] === 'debug') console.log(JSON.stringify({ models: [{ slug: 'fixture', display_name: 'Fixture' }] }));
else if (args.includes('--help')) console.log('--name <name>\n--replay-user-messages');
else if (args.includes('--no-session-persistence')) send({ type: 'control_response', response: { subtype: 'success', response: { models: [{ value: 'fixture' }] } } });
else if (engine === 'claude') claude();
else if (args[0] === 'app-server') codex();
