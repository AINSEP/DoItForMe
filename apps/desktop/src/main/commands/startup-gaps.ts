import type { UnavailableTool } from '@jini-ai/mcp';
import { redactData } from '@difm/contracts';
import type { ToolGapEntry } from '@jini-ai/core/contracts/site/daemon-tool-audit';

export function startupGaps(surface: { listUnavailableTools(): readonly UnavailableTool[] }) {
  const unavailable = redactData(surface.listUnavailableTools(), { redactPii: true });
  if (unavailable.length) console.warn('Unavailable assistant tools', unavailable);
  const at = new Date().toISOString();
  const entries = unavailable.map(({ id, source, reason }): ToolGapEntry => ({
    type: 'tool_gap', id: 'startup:' + id, at, site: 'difm', chatId: 'startup', runId: 'startup',
    provider: 'jini', toolUsed: id, summary: source, gapLine: reason,
  }));
  return { unavailable, entries };
}
