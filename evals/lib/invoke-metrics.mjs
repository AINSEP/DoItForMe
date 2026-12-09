import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isKnownTool404 } from './tool-failures.mjs';

const invalidInput = /(?:HTTP (?:400|413|422)\b|\bBAD_REQUEST\b|\bDIFM_UNAVAILABLE\b|invalid[_ -](?:command[_ -])?(?:input|tab|page|argument)|unknown[_ -](?:item|tool|command|page)|validation error|rejected its input|could not use these arguments|there is no command|not available in this chat|only a published tab)/i;
const approvalResult = /DIFM_APPROVAL|approval (?:was )?(?:required|declined|expired|cancelled)|denied during confirmation/i;
const toolName = (data) => (data.bridgeCall?.name ?? data.name ?? '').replace(/^(?:functions\.)?mcp__jini__/, '');
export const delegatedTools = new Set(['invoke', 'run_command', 'execute_delegated_tool', 'execute_readonly_delegated_tool']);
export const metaTools = new Set(['find', 'get', 'search_commands', 'describe_command', 'search_tools', 'describe_tool']);
const commandTools = new Set([...delegatedTools, ...metaTools]);

export function uniqueToolCalls(events, since, { include = () => true, pairDispatches = true } = {}) {
  const calls = new Map();
  const delegated = new Set();
  for (const { at, runId, event, data } of events) {
    if (event !== 'agent' || at < since) continue;
    const name = toolName(data);
    if (data.type === 'tool_use' && name && include(name)) {
      const input = data.bridgeCall?.input ?? data.input;
      const key = runId + ':' + data.id;
      if (!calls.has(key)) calls.set(key, { at, runId, name, command: typeof input?.toolId === 'string' ? input.toolId : typeof input?.command === 'string' ? input.command : null,
        bridge: data.toolOrigin === 'bridge', input, delegated: delegatedTools.has(name) });
    }
    if (data.type === 'tool_result') {
      const key = runId + ':' + data.toolUseId;
      const destination = data.delegatedToolUseId && calls.get(runId + ':' + data.delegatedToolUseId);
      if (data.delegatedToolUseId && (!pairDispatches || destination?.bridge)) delegated.add(key);
      const call = calls.get(key);
      if (!call) continue;
      if (pairDispatches && destination?.bridge && call.delegated) {
        destination.delegated = true;
        destination.dispatch = call.name;
      }
      call.result = data;
      call.resultAt = at;
      const result = typeof data.content === 'string' ? data.content : JSON.stringify(data.content ?? '');
      if (data.outcome === 'unknown') continue;
      call.invalid = !approvalResult.test(result) && invalidInput.test(result) &&
        (data.isError || data.content?.ok === false || /"ok"\s*:\s*false/.test(result));
      call.failed = !isKnownTool404(call.name, result) &&
        Boolean(call.invalid || data.isError || data.content?.ok === false || ['failed', 'invalid'].includes(data.outcome));
    }
  }
  // The same dispatch can appear under both an engine ID and a bridge ID. The boundary event
  // is authoritative. Keep an engine-only request when it was rejected before crossing it.
  const ordered = [...calls].filter(([key]) => !delegated.has(key)).map(([, call]) => call).sort((a, b) => a.at - b.at);
  const paired = new Set();
  const unique = ordered.filter((call, i) => {
    if (call.bridge) return true;
    const copy = ordered.find((other, j) => j > i && other.bridge && !paired.has(other) &&
      other.runId === call.runId && other.at - call.at <= 1000 &&
      (!pairDispatches || call.resultAt === undefined || other.at <= call.resultAt) &&
      ((other.name === call.name && JSON.stringify(other.input) === JSON.stringify(call.input)) ||
        (pairDispatches && call.delegated && call.command &&
          (other.name === call.command || other.name === 'difm_command_dispatch' && other.command === call.command) &&
          JSON.stringify(other.input?.input ?? other.input ?? {}) === JSON.stringify(call.input?.input ?? {}))));
    if (copy) {
      paired.add(copy);
      if (call.delegated && pairDispatches) {
        copy.delegated = true;
        copy.dispatch = call.name;
      }
    }
    return !copy;
  });
  return unique;
}

export function scoreInvokes({ events, since, command, successAt }) {
  const unique = uniqueToolCalls(events, since, { include: (name) => commandTools.has(name), pairDispatches: false });
  const first = unique.find(({ name }) => delegatedTools.has(name));
  return {
    invalid: unique.filter((call) => call.invalid && (successAt === undefined || call.at <= successAt)).length,
    ...(command && { firstInvoke: first?.command ?? null, firstValid: first?.invalid === undefined ? null : !first.invalid,
      targetFirstValid: first?.command === command && first.invalid !== undefined ? !first.invalid : null }),
  };
}

export async function readToolEvents(dataDir) {
  const content = await readFile(path.join(dataDir, 'eval-events.jsonl'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  return content.split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

export async function measureInvokes({ dataDir, ...options }) {
  return scoreInvokes({ ...options, events: await readToolEvents(dataDir) });
}

export function summaryLines(attempts) {
  const lines = ['Engine | Pass rate | First invoke valid | No completed invoke', '--- | --- | --- | ---'];
  const engines = [...new Set(attempts.map(({ engine }) => engine))];
  const rate = (n, d) => d ? `${n}/${d} (${Math.round(100 * n / d)}%)` : '—';
  for (const engine of engines) {
    const ran = attempts.filter((a) => a.engine === engine && a.status !== 'skipped');
    const first = ran.filter((a) => a.command);
    const measured = first.filter((a) => typeof a.invokeMetrics?.firstValid === 'boolean');
    lines.push(`${engine} | ${rate(ran.filter((a) => a.status === 'pass').length, ran.length)} | ${rate(measured.filter((a) => a.invokeMetrics.firstValid).length, measured.length)} | ${first.length - measured.length}`);
  }
  const navigation = attempts.filter((a) => a.navigation && a.status !== 'skipped');
  if (navigation.length) {
    lines.push('', 'Navigation case | Engine | Attempt | Destination reached | Final route | Invalid calls | Time (s)',
      '--- | --- | --- | --- | --- | --- | ---');
    for (const { id, engine, attempt, seconds, navigation: nav, invokeMetrics } of navigation) {
      const hash = (nav.hash ?? '—').replaceAll('|', '\\|');
      lines.push(`${id} | ${engine} | ${attempt} | ${nav.reached ? 'yes' : 'no'} | ${hash} | ${invokeMetrics?.invalid ?? '—'} | ${seconds}`);
    }
  }
  const commands = attempts.filter((a) => a.command && a.status !== 'skipped');
  if (commands.length) {
    lines.push('', 'Command | Engine | First actual invoke | First invoke valid | Target was first and valid | Pass rate',
      '--- | --- | --- | --- | --- | ---');
    for (const command of [...new Set(commands.map((a) => a.command))]) {
      for (const engine of engines) {
        const ran = commands.filter((a) => a.command === command && a.engine === engine);
        if (!ran.length) continue;
        const first = ran.filter((a) => typeof a.invokeMetrics?.firstValid === 'boolean');
        lines.push(`${command} | ${engine} | ${[...new Set(ran.map((a) => (a.invokeMetrics?.firstInvoke ?? '—').replace(/[|\r\n]/g, ' ')))].join(', ')} | ${rate(first.filter((a) => a.invokeMetrics.firstValid).length, first.length)} | ${rate(first.filter((a) => a.invokeMetrics.targetFirstValid).length, ran.length)} | ${rate(ran.filter((a) => a.status === 'pass').length, ran.length)}`);
      }
    }
  }
  return lines;
}
