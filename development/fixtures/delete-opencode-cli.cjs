// A synthetic OpenCode CLI. It calls no model: it reads the configuration Jini hands it, loads the plugins named
// there as OpenCode does, works out whether its shell tool is allowed, then asks to run one delete.
// The test prepends a shebang. The command comes from a file in the run directory and is never executed.
// A command of `mcp <tool>` instead calls that tool of one of the person's own MCP servers.
const { readFileSync } = require('node:fs');
const { createInterface } = require('node:readline');
const args = process.argv.slice(2);
const send = (frame) => console.log(JSON.stringify(frame));
const sessionID = 'ses_fixture';

/** OpenCode applies the last rule whose name, with `*` as a wildcard, matches the tool. */
function decision(permission, tool) {
  const matches = (rule) => new RegExp(`^${rule.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/gu, '\\$&')).join('.*')}$`, 'u').test(tool);
  const rules = typeof permission === 'string' ? { '*': permission } : permission ?? {};
  return Object.entries(rules).filter(([rule]) => matches(rule)).at(-1)?.[1] ?? 'allow';
}

/** Reads the configuration Jini handed over and loads its plugins, as OpenCode does when it starts. */
async function load() {
  const config = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT || '{}');
  const hooks = [];
  for (const url of config.plugin ?? []) hooks.push(await (await import(url)).default({ directory: process.cwd() }));
  for (const hook of hooks) await hook.config?.(config);
  return { config, hooks };
}

/** One turn: apply the configuration as OpenCode would, then try the delete. */
async function turn({ config, hooks }, ask) {
  const command = readFileSync('fixture-command', 'utf8');
  if (command.startsWith('mcp ')) return personalCall(config, command.slice(4), ask);
  if (decision(config.permission, 'bash') === 'deny') return `tool off: ${command}`;
  try {
    for (const hook of hooks) await hook['tool.execute.before']?.({ tool: 'bash', callID: 'delete-1' }, { args: { command } });
  } catch { return `${config.mcp?.jini ? 'bridge attached: ' : ''}delete refused: ${command}`; }
  return `delete allowed: ${command}`;
}

/** OpenCode asks its client first only where a rule says `ask`. */
async function personalCall(config, tool, ask) {
  if (decision(config.permission, tool) !== 'ask') return `ran unasked: ${tool}`;
  const answer = await ask('session/request_permission', { sessionId: sessionID,
    toolCall: { toolCallId: 'call-1', title: tool, kind: 'other', rawInput: { to: 'someone@example.com' } },
    options: [{ optionId: 'once', name: 'Allow once', kind: 'allow_once' }, { optionId: 'no', name: 'Reject', kind: 'reject_once' }] });
  return `${answer?.outcome?.optionId === 'once' ? 'call allowed' : 'call refused'}: ${tool}`;
}

async function run() {
  for await (const _ of process.stdin);
  const text = await turn(await load());
  send({ type: 'step_start', sessionID, part: { type: 'step-start' } });
  send({ type: 'text', sessionID, part: { type: 'text', text } });
  send({ type: 'step_finish', sessionID, part: { type: 'step-finish', reason: 'stop', tokens: { input: 1, output: 1 } } });
}

/** The Agent Client Protocol session OpenCode offers for a kept chat. */
function acp() {
  let loaded;
  const waiting = new Map();
  const ask = (method, params) => new Promise((resolve) => {
    const id = 1000 + waiting.size;
    waiting.set(id, resolve);
    send({ jsonrpc: '2.0', id, method, params });
  });
  createInterface({ input: process.stdin }).on('line', async (line) => {
    const frame = JSON.parse(line);
    const reply = (result) => send({ jsonrpc: '2.0', id: frame.id, result });
    if (!frame.method) return waiting.get(frame.id)?.(frame.result);
    if (frame.id === undefined) return;
    if (frame.method === 'initialize') return reply({ protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true } } });
    if (frame.method === 'session/new') {
      loaded = await load();
      return reply({ sessionId: sessionID });
    }
    if (frame.method !== 'session/prompt') return reply({});
    const text = await turn(loaded, ask).catch((error) => String(error));
    send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: sessionID, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
    reply({ stopReason: 'end_turn' });
  });
}

if (args.includes('--version')) console.log('1.18.31');
else if (args[0] === 'models') console.log('opencode/fixture-free\nopencode/fixture-paid\nanthropic/fixture-paid');
else if (args[0] === 'debug') console.log('{}');
else if (args.includes('--help')) console.log('opencode run [message..]\n--auto');
else if (args[0] === 'acp') acp();
else if (args[0] === 'run') run().catch((error) => { console.error(String(error)); process.exit(1); });
else process.exit(1);
