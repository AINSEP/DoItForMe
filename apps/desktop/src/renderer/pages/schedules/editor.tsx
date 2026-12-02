import { fastApiId } from '../../../contracts/fast-api.ts';
import { useState } from 'react';
import type { Timing } from '@difm/scheduler';
import type { DesktopScheduleInput, ScheduleContext } from '../../../contracts/schedules.ts';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function entry({ form, key }: { form: FormData; key: string }) {
  return String(form.get(key) ?? '').trim();
}

function readTiming({ form, kind }: { form: FormData; kind: Timing['kind'] }): Timing {
  const read = (key: string) => entry({ form, key });
  if (kind === 'cron') return { kind, expression: read('expression') };
  if (kind === 'hourly') return { kind, minute: Number(read('minute')) };
  if (kind === 'weekly') return { kind, time: read('time'), weekday: Number(read('weekday')) };
  return { kind, time: read('time') };
}

type Handler = DesktopScheduleInput['job']['handler'];
type PromptInput = Extract<DesktopScheduleInput['job'], { handler: 'run-prompt' }>['input'];
type WatchInput = Extract<DesktopScheduleInput['job'], { handler: 'watch-url' }>['input'];

function readJob({ form, handler }: { form: FormData; handler: Handler }): DesktopScheduleInput['job'] {
  const read = (key: string) => entry({ form, key });
  if (handler === 'chat-retention') return { kind: 'model-free', handler, input: { thresholdBytes: Math.round(Number(read('threshold')) * 1_000_000_000) } };
  const url = read('url');
  const watch = { url, reader: read('reader') || undefined };
  if (handler === 'watch-url') return { kind: 'model-free', handler, input: watch };
  return { kind: 'agent', handler, input: { engine: read('engine') || undefined, model: read('model') || undefined,
    templateId: read('template') || undefined, artifactKind: read('artifactKind') || undefined, prompt: read('prompt'), watch: url ? watch : undefined } };
}

function readForm({ form, kind, handler }: { form: FormData; kind: Timing['kind']; handler: Handler }): DesktopScheduleInput {
  return {
    name: entry({ form, key: 'name' }), timezone: entry({ form, key: 'timezone' }),
    timing: readTiming({ form, kind }), enabled: form.has('enabled'), catchUp: form.has('catchUp'),
    job: readJob({ form, handler }), limits: {
      timeMs: Number(entry({ form, key: 'seconds' })) * 1000,
      tokens: handler === 'run-prompt' ? Number(entry({ form, key: 'tokens' })) : 0, costMicros: 0,
    },
  };
}

function CadenceFields({ initial, kind }: { initial?: Timing; kind: Timing['kind'] }) {
  if (kind === 'cron') return <label>Cron expression<input name="expression" required maxLength={180}
    placeholder="0 8 * * 1-5" defaultValue={initial?.kind === 'cron' ? initial.expression : ''} />
    <small>Minute, hour, day of month, month, day of week.</small></label>;
  if (kind === 'hourly') return <label>Minute of the hour<input name="minute" type="number" required min={0} max={59}
    defaultValue={initial?.kind === 'hourly' ? initial.minute : 0} /></label>;
  return <label>Local time<input name="time" type="time" required defaultValue={initial && 'time' in initial ? initial.time : '08:00'} /></label>;
}

function TimingFields({ initial, kind, setKind }: { initial?: Timing; kind: Timing['kind']; setKind: (kind: Timing['kind']) => void }) {
  return <>
    <label>Repeat<select value={kind} onChange={(event) => setKind(event.currentTarget.value as Timing['kind'])}>
      <option value="hourly">Hourly</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option>
      <option value="weekly">Weekly</option><option value="cron">Advanced cron</option>
    </select></label>
    <CadenceFields initial={initial} kind={kind} />
    {kind === 'weekly' && <label>Day<select name="weekday" defaultValue={initial?.kind === 'weekly' ? initial.weekday : 1}>
      {days.map((day, index) => <option key={day} value={index}>{day}</option>)}
    </select></label>}
  </>;
}

function WatchFields({ input, readers, optional }: { input?: WatchInput; readers: ScheduleContext['readers']; optional?: boolean }) {
  const unavailable = input?.reader && !readers.some(({ id }) => id === input.reader);
  return <>
    <label>Public URL{optional ? ' (optional)' : ''}<input name="url" type="url" required={!optional} maxLength={2048} defaultValue={input?.url} /></label>
    {(readers.length > 0 || unavailable) && <label>Feed reader<select name="reader" defaultValue={input?.reader ?? ''}>
      <option value="">Page content</option>
      {unavailable && <option value={input.reader}>Reader plugin unavailable</option>}
      {readers.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select></label>}
  </>;
}

function TemplateFields({ input, templates }: { input?: PromptInput; templates: ScheduleContext['templates'] }) {
  const [template, setTemplate] = useState(input?.templateId ?? '');
  const kinds = templates.find(({ id }) => id === template)?.artifacts ?? [];
  return <>
    <label>Task template (optional)<select name="template" value={template} onChange={(event) => setTemplate(event.currentTarget.value)}>
      <option value="">Save to the run log</option>
      {template && !templates.some(({ id }) => id === template) && <option value={template}>Template unavailable</option>}
      {templates.map(({ id, title, type }) => <option value={id} key={id}>{title} · {type}</option>)}
    </select></label>
    {kinds.length > 0 && <label>Draft kind<select name="artifactKind" key={template} defaultValue={input?.artifactKind ?? ''}>
      <option value="">Default for this task type</option>
      {kinds.map((kind) => <option key={kind}>{kind}</option>)}
    </select></label>}
  </>;
}

function ScheduleModel({ engine, context, current }: { engine: string; context: ScheduleContext; current?: string }) {
  if (engine !== fastApiId) return <label>Model (optional)<input name="model" maxLength={128} defaultValue={current} /></label>;
  const models = context.engines.find(({ id }) => id === engine)?.models ?? [];
  const available = models.some(({ id }) => id === current);
  return <label>API model<select name="model" required defaultValue={available ? current : ''}>
    <option value="" disabled>{current && !available ? 'Saved preset unavailable' : 'Choose a preset'}</option>
    {models.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
  </select></label>;
}

function EngineFields({ input, context }: { input?: PromptInput; context: ScheduleContext }) {
  const [engine, setEngine] = useState(input?.engine ?? '');
  const unavailable = engine && !context.engines.some(({ id }) => id === engine);
  return <>
    <label>Engine<select name="engine" required value={engine} onChange={(event) => setEngine(event.target.value)}>
      <option value="" disabled>Choose an engine</option>
      {unavailable && <option value={engine} disabled>Engine unavailable</option>}
      {context.engines.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <ScheduleModel key={engine} engine={engine} context={context} current={input?.engine === engine ? input?.model : undefined} />
  </>;
}

function PromptFields({ input, context, tokens }: { input?: PromptInput; context: ScheduleContext; tokens: number }) {
  return <>
    <EngineFields input={input} context={context} />
    <label className="difm-schedule-wide">Prompt<textarea name="prompt" required maxLength={3000} rows={4} defaultValue={input?.prompt} /></label>
    <TemplateFields input={input} templates={context.templates} />
    <WatchFields input={input?.watch} readers={context.readers} optional />
    <label>Reported token budget<input name="tokens" type="number" required min={1} max={100000} defaultValue={tokens} />
      <small>The selected engine uses its own account and may report usage after generation.</small></label>
  </>;
}

function JobFields({ initial, context, handler, setHandler }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; handler: Handler; setHandler: (handler: Handler) => void;
}) {
  const job = initial?.job;
  return <>
    <label>Job<select value={handler} onChange={(event) => setHandler(event.currentTarget.value as Handler)}>
      <option value="chat-retention">Chat retention</option><option value="run-prompt">Run a prompt</option>
      <option value="watch-url">Watch a URL or feed</option>
    </select></label>
    <JobConfiguration key={handler} job={job} handler={handler} context={context} tokens={initial?.limits.tokens || 6144} />
  </>;
}

function JobConfiguration({ job, handler, context, tokens }: {
  job?: DesktopScheduleInput['job']; handler: Handler; context: ScheduleContext; tokens: number;
}) {
  if (handler === 'run-prompt') return <PromptFields input={job?.handler === handler ? job.input : undefined} context={context} tokens={tokens} />;
  if (handler === 'watch-url') return <WatchFields input={job?.handler === handler ? job.input : undefined} readers={context.readers} />;
  return <label>Chat database threshold (GB)<input name="threshold" type="number" required min={0.000000001} max={1000} step="any"
    defaultValue={job?.handler === handler ? job.input.thresholdBytes / 1_000_000_000 : 2} />
    <small>Permanently removes the oldest unpinned, inactive chats to free space for reuse.</small></label>;
}

function LimitsAndOptions({ initial }: { initial?: DesktopScheduleInput }) {
  return <>
    <label>Time limit (seconds)<input name="seconds" required type="number" min={1} max={600} defaultValue={(initial?.limits.timeMs ?? 120_000) / 1000} /></label>
    <div className="difm-schedule-options">
      <label><input name="enabled" type="checkbox" defaultChecked={initial?.enabled ?? true} /> Enabled</label>
      <label><input name="catchUp" type="checkbox" defaultChecked={initial?.catchUp ?? true} /> Run once on launch after missed runs</label>
    </div>
  </>;
}

function ScheduleIdentity({ initial }: { initial?: DesktopScheduleInput }) {
  return <>
    <label>Name<input name="name" required maxLength={120} autoFocus defaultValue={initial?.name} /></label>
    <label>Time zone<input name="timezone" list="difm-schedule-timezones" required
      defaultValue={initial?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} /></label>
    <datalist id="difm-schedule-timezones">{Intl.supportedValuesOf('timeZone').map((zone) => <option key={zone} value={zone} />)}</datalist>
  </>;
}

export function ScheduleEditor({ initial, context, busy, onSave, onClose }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; busy: boolean;
  onSave: (input: DesktopScheduleInput) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Timing['kind']>(initial?.timing.kind ?? 'weekdays');
  const [handler, setHandler] = useState<Handler>(initial?.job.handler ?? 'chat-retention');
  return <section className="difm-schedule-card" aria-label="Schedule editor">
    <h2>{initial ? 'Edit schedule' : 'New schedule'}</h2>
    <form className="difm-schedule-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(readForm({ form: new FormData(event.currentTarget), kind, handler }));
    }}>
      <ScheduleIdentity initial={initial} />
      <TimingFields initial={initial?.timing} kind={kind} setKind={setKind} />
      <JobFields initial={initial} context={context} handler={handler} setHandler={setHandler} />
      <LimitsAndOptions initial={initial} />
      <div className="difm-schedule-actions difm-schedule-wide">
        <button type="submit" disabled={busy}>{initial ? 'Save changes' : 'Create schedule'}</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </section>;
}
