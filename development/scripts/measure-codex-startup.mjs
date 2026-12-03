#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const prefix = '[difm:codex-startup] ';
const spans = {
  'To initializing': ['turn_received', 'adapter_initialized'],
  'To first output': ['turn_received', 'first_output'],
  'To first text': ['turn_received', 'first_text'],
  'Total': ['turn_received', 'run_end'],
  'Before chat preparation': ['turn_received', 'chat_preparation'],
  'Host preflight': ['host_turn', 'run_created'],
  'Launch resolution': ['launch_resolve_start', 'launch_resolve_end'],
  'Model resolution': ['model_resolve_start', 'model_resolve_end'],
  'Bridge configuration': ['bridge_config_start', 'bridge_config_end'],
  'Codex home staging': ['home_stage_start', 'home_stage_end'],
  'Spawn call': ['spawn_start', 'spawn_end'],
  'Spawn to bridge callback': ['spawn_start', 'bridge_catalog_start'],
  'Spawn to first stdout': ['spawn_start', 'first_stdout'],
  'Spawn to initializing': ['spawn_start', 'adapter_initialized'],
  'Bridge catalog callbacks': ['bridge_catalog_start', 'bridge_catalog_end'],
  'Initializing to first output': ['adapter_initialized', 'first_output'],
};

async function collect(files) {
  const turns = new Map();
  let skipped = 0;
  for (const file of files) {
    const lines = createInterface({ input: file === '-' ? process.stdin : createReadStream(file), crlfDelay: Infinity });
    for await (const line of lines) {
      const index = line.indexOf(prefix);
      if (index === -1) continue;
      let entry;
      try { entry = JSON.parse(line.slice(index + prefix.length)); }
      catch { skipped++; continue; }
      if (typeof entry?.traceId !== 'string' || typeof entry.phase !== 'string' || !Number.isFinite(entry.elapsedMs)) {
        skipped++;
        continue;
      }
      let phases = turns.get(entry.traceId);
      if (!phases) { phases = new Map(); turns.set(entry.traceId, phases); }
      phases.set(entry.phase, entry);
    }
  }
  if (skipped) console.error(`Skipped ${skipped} malformed timing lines.`);
  return turns;
}

const display = (ms) => ms === undefined ? '–' : (ms / 1000).toFixed(3);
function duration(phases, [from, to]) {
  const start = phases.get(from)?.elapsedMs;
  const end = phases.get(to)?.elapsedMs;
  if (start !== undefined && end !== undefined && end >= start) return end - start;
}

function summarize(turns) {
  const primary = ['To initializing', 'To first output', 'To first text', 'Total'];
  const rows = [...turns].map(([trace, phases]) => ({
    turn: (phases.get('run_created')?.runId ?? trace).slice(0, 8),
    status: phases.get('run_end')?.status ?? 'incomplete',
    ...Object.fromEntries(primary.map((name) => [name, display(duration(phases, spans[name]))])),
    'Descriptors requested': phases.get('bridge_config_end')?.count ?? '–',
    'Catalog handler': display(phases.get('bridge_catalog_end')?.handlerMs),
  }));
  console.log('Durations in seconds (– = a missing or out-of-order boundary).');
  console.table(rows);
  const successful = [...turns.values()].filter((phases) => phases.get('run_end')?.status === 'succeeded');
  const stats = Object.entries(spans).map(([phase, span]) => {
    const values = successful.map((phases) => duration(phases, span)).filter(Number.isFinite).sort((a, b) => a - b);
    const n = values.length;
    const median = n ? (values[Math.floor((n - 1) / 2)] + values[Math.floor(n / 2)]) / 2 : undefined;
    return { phase, n, mean: display(n ? values.reduce((sum, ms) => sum + ms, 0) / n : undefined), median: display(median) };
  });
  console.log(`${successful.length} succeeded / ${turns.size} observed. Aggregates use succeeded turns with both boundaries.`);
  console.table(stats);
}

const files = process.argv.slice(2);
if (files.includes('--help')) {
  console.log('Usage: node development/scripts/measure-codex-startup.mjs [LOG ...]\nReads stdin with no LOG or with -. Set DIFM_CODEX_STARTUP_TIMING=1 on the app host.');
} else {
  try {
    const turns = await collect(files.length ? files : ['-']);
    if (turns.size) summarize(turns);
    else { console.error('No Codex startup timings found. Set DIFM_CODEX_STARTUP_TIMING=1 on the app host.'); process.exitCode = 1; }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
