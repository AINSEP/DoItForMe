import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { incidentRecord } from '../../../contracts/diagnostics.ts';
import type { Diagnostics } from './index.ts';

const readNotice = '[difm] Could not read how the previous run ended.';
const writeNotice = '[difm] Could not save the run marker. An unexpected exit of this run may go unrecorded.';
const removeNotice = '[difm] Could not remove the run marker. The next start may report an unexpected exit.';

type ProcessLabel = 'processType' | 'reason' | 'exitCode' | 'runStartedAt' | 'runVersion';
type Labels = Record<string, string | number>;
type Gone = { reason: string; exitCode: number; type?: string };

type ProcessApp = {
  on(name: 'render-process-gone', listener: (event: unknown, contents: unknown, details: Gone) => void): unknown;
  on(name: 'child-process-gone', listener: (event: unknown, details: Gone) => void): unknown;
  once(name: 'will-quit', listener: () => void): unknown;
};

/** The notice plus the failure's code or class, never its message, which can quote a path or file text. */
function noteFailure(notice: string, error: unknown) {
  const failure = error as NodeJS.ErrnoException | null;
  console.warn(notice, failure?.code ?? failure?.name);
}

function accepted(name: ProcessLabel, value: unknown) {
  return incidentRecord.shape[name].safeParse(value).data;
}

/** Electron's details, reduced to fixed labels. A value the schema does not know becomes `unknown`. */
function goneLabels({ reason, exitCode, type }: Gone): Labels {
  const code = accepted('exitCode', exitCode);
  return {
    reason: accepted('reason', reason) ?? 'unknown',
    ...(code === undefined ? {} : { exitCode: code }),
    ...(type === undefined ? {} : { processType: accepted('processType', type.toLowerCase().replaceAll(' ', '-')) ?? 'unknown' }),
  };
}

/** The labels of a parsed marker that are safe to keep. */
function previousRun(text: string): Labels {
  let marker: { startedAt?: unknown; version?: unknown } | null | undefined;
  try { marker = JSON.parse(text) as typeof marker; }
  catch (error) { noteFailure(readNotice, error); }
  const startedAt = accepted('runStartedAt', marker?.startedAt);
  const version = accepted('runVersion', marker?.version);
  return { ...(startedAt ? { runStartedAt: startedAt } : {}), ...(version ? { runVersion: version } : {}) };
}

/** A marker that survived to this start means the previous run never reached a normal quit. */
function openRunMarker({ userData, version, record }: { userData: string; version: string; record: (labels: Labels) => void }) {
  const file = path.join(userData, 'diagnostics-run.json');
  try { record(previousRun(readFileSync(file, 'utf8'))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') noteFailure(readNotice, error);
  }
  try {
    const temporary = file + '.next';
    writeFileSync(temporary, JSON.stringify({ startedAt: new Date().toISOString(), version }), { mode: 0o600 });
    renameSync(temporary, file);
  } catch (error) { noteFailure(writeNotice, error); }
  return () => {
    try { rmSync(file, { force: true }); }
    catch (error) { noteFailure(removeNotice, error); }
  };
}

/** Call only in the instance that owns the profile: it replaces that profile's run marker. */
export function bindProcessIncidents({ app, diagnostics, userData, version }: {
  app: ProcessApp; diagnostics: Pick<Diagnostics, 'incident'>; userData: string; version: string;
}) {
  const gone = (operation: string, details: Gone) => {
    if (details.reason !== 'clean-exit') diagnostics.incident({ operation, attributes: goneLabels(details) });
  };
  app.on('render-process-gone', (_event, _contents, details) => gone('process.renderer_gone', details));
  app.on('child-process-gone', (_event, details) => gone('process.child_gone', details));
  // `will-quit` follows the service drain. A crash, a kill or `app.exit` never emits it, so the marker stays.
  app.once('will-quit', openRunMarker({ userData, version,
    record: (attributes) => { diagnostics.incident({ operation: 'process.unclean_exit', attributes }); } }));
}
