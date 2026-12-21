import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { incidentRecord } from '../../../contracts/diagnostics.ts';
import type { Diagnostics } from './index.ts';

const unrecordedNotice = '[difm] Could not record a run marker failure.';

type ProcessLabel = 'processType' | 'reason' | 'exitCode' | 'runStartedAt' | 'runVersion';
type Labels = Record<string, string | number>;
type Gone = { reason: string; exitCode: number; type?: string };

type ProcessApp = {
  on(name: 'render-process-gone', listener: (event: unknown, contents: unknown, details: Gone) => void): unknown;
  on(name: 'child-process-gone', listener: (event: unknown, details: Gone) => void): unknown;
  once(name: 'will-quit', listener: () => void): unknown;
};

type Reporting = Pick<Diagnostics, 'record'>;

function printUnrecorded(step: string, error: unknown) {
  const failure = error as NodeJS.ErrnoException | null;
  console.warn(unrecordedNotice, step, failure?.code ?? failure?.name);
}

/** A run marker failure becomes an incident. Reporting it never throws: the disk that failed the marker may also fail the log. */
function noteFailure(diagnostics: Reporting, step: 'read' | 'write' | 'remove', error: unknown) {
  // A parse error message quotes the text it read, so only its class is reported.
  const safe = error instanceof SyntaxError ? new SyntaxError('The run marker is damaged.') : error;
  try { diagnostics.record({ operation: 'process.run_marker.' + step, error: safe }); }
  catch (reportFailure) { printUnrecorded(step, reportFailure); }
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
function previousRun(text: string, diagnostics: Reporting): Labels {
  let marker: { startedAt?: unknown; version?: unknown } | null | undefined;
  try { marker = JSON.parse(text) as typeof marker; }
  catch (error) { noteFailure(diagnostics, 'read', error); }
  const startedAt = accepted('runStartedAt', marker?.startedAt);
  const version = accepted('runVersion', marker?.version);
  return { ...(startedAt ? { runStartedAt: startedAt } : {}), ...(version ? { runVersion: version } : {}) };
}

/** A marker that survived to this start means the previous run never reached a normal quit. */
function openRunMarker({ userData, version, diagnostics }: {
  userData: string; version: string; diagnostics: Pick<Diagnostics, 'incident' | 'record'>;
}) {
  const file = path.join(userData, 'diagnostics-run.json');
  try {
    const attributes = previousRun(readFileSync(file, 'utf8'), diagnostics);
    diagnostics.incident({ operation: 'process.unclean_exit', attributes });
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') noteFailure(diagnostics, 'read', error);
  }
  try {
    const temporary = file + '.next';
    writeFileSync(temporary, JSON.stringify({ startedAt: new Date().toISOString(), version }), { mode: 0o600 });
    renameSync(temporary, file);
  } catch (error) { noteFailure(diagnostics, 'write', error); }
  return () => {
    try { rmSync(file, { force: true }); }
    catch (error) { noteFailure(diagnostics, 'remove', error); }
  };
}

/** Call only in the instance that owns the profile: it replaces that profile's run marker. */
export function bindProcessIncidents({ app, diagnostics, userData, version }: {
  app: ProcessApp; diagnostics: Pick<Diagnostics, 'incident' | 'record'>; userData: string; version: string;
}) {
  const gone = (operation: string, details: Gone) => {
    if (details.reason !== 'clean-exit') diagnostics.incident({ operation, attributes: goneLabels(details) });
  };
  app.on('render-process-gone', (_event, _contents, details) => gone('process.renderer_gone', details));
  app.on('child-process-gone', (_event, details) => gone('process.child_gone', details));
  // `will-quit` follows the service drain. A crash, a kill or `app.exit` never emits it, so the marker stays.
  app.once('will-quit', openRunMarker({ userData, version, diagnostics }));
}
