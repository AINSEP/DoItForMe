import { fastApiId } from '../../../contracts/fast-api.ts';
import { useState } from 'react';
import type { Timing } from '@difm/scheduler';
import type { DesktopScheduleInput, ScheduleContext, ScheduleDelivery } from '../../../contracts/schedules.ts';

type RepeatKind = Exclude<Timing['kind'], 'once'>;

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function entry({ form, key }: { form: FormData; key: string }) {
  return String(form.get(key) ?? '').trim();
}

function readTiming({ form, kind }: { form: FormData; kind: RepeatKind }): Timing {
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
  if (handler === 'reminder') return { kind: 'model-free', handler, input: { text: read('reminder') } };
  const url = read('url');
  const selected = read('reader');
  const watch: WatchInput = selected === 'feed' ? { url, format: 'feed' } : { url, reader: selected || undefined };
  if (handler === 'watch-url') return { kind: 'model-free', handler, input: watch };
  return { kind: 'agent', handler, input: readPrompt({ read, watch: url ? watch : undefined }) };
}

function readPrompt({ read, watch }: { read: (key: string) => string; watch?: WatchInput }): PromptInput {
  return { engine: read('engine') || undefined, model: read('model') || undefined, templateId: read('template') || undefined,
    artifactKind: read('artifactKind') || undefined, prompt: read('prompt'), watch };
}

function readForm({ form, kind, handler, delivery }: {
  form: FormData; kind: RepeatKind; handler: Handler; delivery?: ScheduleDelivery;
}): DesktopScheduleInput {
  const once = handler === 'reminder';
  return {
    name: entry({ form, key: 'name' }), delivery,
    timezone: once ? Intl.DateTimeFormat().resolvedOptions().timeZone : entry({ form, key: 'timezone' }),
    timing: once ? { kind: 'once', at: new Date(entry({ form, key: 'once' })).getTime() } : readTiming({ form, kind }),
    enabled: form.has('enabled'), catchUp: once || form.has('catchUp'),
    job: readJob({ form, handler }), limits: {
      timeMs: Number(entry({ form, key: 'seconds' })) * 1000,
      tokens: handler === 'run-prompt' ? Number(entry({ form, key: 'tokens' })) : 0, costMicros: 0,
    },
  };
}

function CadenceFields({ initial, kind }: { initial?: Timing; kind: RepeatKind }) {
  if (kind === 'cron') return <label>Cron expression<input name="expression" required maxLength={180}
    placeholder="0 8 * * 1-5" defaultValue={initial?.kind === 'cron' ? initial.expression : ''} />
    <small>Minute, hour, day of month, month, day of week.</small></label>;
  if (kind === 'hourly') return <label>Minute of the hour<input name="minute" type="number" required min={0} max={59}
    defaultValue={initial?.kind === 'hourly' ? initial.minute : 0} /></label>;
  return <label>Local time<input name="time" type="time" required defaultValue={initial && 'time' in initial ? initial.time : '08:00'} /></label>;
}

function TimingFields({ initial, kind, setKind }: { initial?: Timing; kind: RepeatKind; setKind: (kind: RepeatKind) => void }) {
  return <>
    <label>Repeat<select value={kind} onChange={(event) => setKind(event.currentTarget.value as RepeatKind)}>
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
    <label>Source format<select name="reader" defaultValue={input?.format ?? input?.reader ?? ''}>
      <option value="">Page content</option>
      <option value="feed">RSS or Atom feed</option>
      {unavailable && <option value={input.reader}>Reader plugin unavailable</option>}
      {readers.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select></label>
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
      <option value="watch-url">Watch a URL or feed</option><option value="reminder">One-time reminder</option>
    </select></label>
    <JobConfiguration key={handler} job={job} handler={handler} context={context} tokens={initial?.limits.tokens || 6144} />
  </>;
}

function JobConfiguration({ job, handler, context, tokens }: {
  job?: DesktopScheduleInput['job']; handler: Handler; context: ScheduleContext; tokens: number;
}) {
  if (handler === 'run-prompt') return <PromptFields input={configuredJob(job, handler)?.input} context={context} tokens={tokens} />;
  if (handler === 'reminder') return <ReminderText text={configuredJob(job, handler)?.input.text} />;
  if (handler === 'watch-url') return <WatchFields input={configuredJob(job, handler)?.input} readers={context.readers} />;
  return <RetentionThreshold bytes={configuredJob(job, handler)?.input.thresholdBytes} />;
}

type ConfiguredJob<H extends Handler> = Extract<DesktopScheduleInput['job'], { handler: H }>;

function configuredJob<H extends Handler>(job: DesktopScheduleInput['job'] | undefined, handler: H): ConfiguredJob<H> | undefined {
  return job?.handler === handler ? job as ConfiguredJob<H> : undefined;
}

function ReminderText({ text }: { text?: string }) {
  return <label className="difm-schedule-wide">Reminder text
    <textarea name="reminder" required rows={3} maxLength={1000} defaultValue={text} />
  </label>;
}

function RetentionThreshold({ bytes = 2_000_000_000 }: { bytes?: number }) {
  return <label>Chat database threshold (GB)<input name="threshold" type="number" required min={0.000000001} max={1000} step="any"
    defaultValue={bytes / 1_000_000_000} />
    <small>Permanently removes the oldest unpinned, inactive chats to free space for reuse.</small></label>;
}

function LimitsAndOptions({ initial, once }: { initial?: DesktopScheduleInput; once: boolean }) {
  return <>
    <label>Time limit (seconds)<input name="seconds" required type="number" min={1} max={600} defaultValue={(initial?.limits.timeMs ?? 120_000) / 1000} /></label>
    <div className="difm-schedule-options">
      <label><input name="enabled" type="checkbox" defaultChecked={initial?.enabled ?? true} /> Enabled</label>
      {!once && <label><input name="catchUp" type="checkbox" defaultChecked={initial?.catchUp ?? true} /> Run once on launch after missed runs</label>}
    </div>
  </>;
}

function ScheduleIdentity({ initial, once }: { initial?: DesktopScheduleInput; once: boolean }) {
  return <>
    <label>Name<input name="name" required maxLength={120} autoFocus defaultValue={initial?.name} /></label>
    {!once && <label>Time zone<input name="timezone" list="difm-schedule-timezones" required
      defaultValue={initial?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} /></label>}
    <datalist id="difm-schedule-timezones">{Intl.supportedValuesOf('timeZone').map((zone) => <option key={zone} value={zone} />)}</datalist>
  </>;
}

function localDateTime(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function DeliveryField({ initial, targets, handler }: {
  initial?: DesktopScheduleInput; targets: ScheduleContext['deliveryTargets']; handler: Handler;
}) {
  if (handler === 'chat-retention') return null;
  const saved = initial?.delivery;
  const value = defaultDelivery({ initial, handler });
  const unavailable = saved?.kind === 'channel' && !targets.some(({ pairingId }) => pairingId === saved.pairingId) ? saved : undefined;
  return <label>Deliver result<select name="delivery" key={handler} defaultValue={value}>
    {handler !== 'reminder' && <option value="log">Run log only</option>}
    <option value="desktop">Desktop notification</option>
    {unavailable && <option value={unavailable.pairingId}>Saved channel unavailable</option>}
    {targets.map(({ pairingId, label }) => <option value={pairingId} key={pairingId}>{label}</option>)}
  </select></label>;
}

function defaultDelivery({ initial, handler }: { initial?: DesktopScheduleInput; handler: Handler }) {
  const saved = initial?.delivery;
  if (saved?.kind === 'channel') return saved.pairingId;
  if (saved) return saved.kind;
  return initial?.job.handler === handler && handler !== 'reminder' ? 'log' : 'desktop';
}

function deliveryFrom({ form, handler, targets, saved }: {
  form: FormData; handler: Handler; targets: ScheduleContext['deliveryTargets']; saved?: ScheduleDelivery;
}): ScheduleDelivery | undefined {
  if (handler === 'chat-retention') return;
  const value = entry({ form, key: 'delivery' });
  if (value === 'desktop') return { kind: 'desktop' };
  const target = targets.find(({ pairingId }) => pairingId === value);
  if (target) return { kind: 'channel', id: target.id, pairingId: value };
  if (saved?.kind === 'channel' && saved.pairingId === value) return saved;
}

function initialRepeat(timing?: Timing): RepeatKind {
  return timing && timing.kind !== 'once' ? timing.kind : 'weekdays';
}

function ReminderTime({ timing }: { timing?: Timing }) {
  return <label>Remind me at (local time)<input name="once" type="datetime-local" required
    defaultValue={timing?.kind === 'once' ? localDateTime(timing.at) : ''} /></label>;
}

export function ScheduleEditor({ initial, context, busy, onSave, onClose }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; busy: boolean;
  onSave: (input: DesktopScheduleInput) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<RepeatKind>(initialRepeat(initial?.timing));
  const [handler, setHandler] = useState<Handler>(initial?.job.handler ?? 'chat-retention');
  const once = handler === 'reminder';
  return <section className="difm-schedule-card" aria-label="Schedule editor">
    <h2>{initial ? 'Edit schedule' : 'New schedule'}</h2>
    <form className="difm-schedule-form" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const delivery = deliveryFrom({ form, handler, targets: context.deliveryTargets, saved: initial?.delivery });
      onSave(readForm({ form, kind, handler, delivery }));
    }}>
      <ScheduleIdentity initial={initial} once={once} />
      <JobFields initial={initial} context={context} handler={handler} setHandler={setHandler} />
      {once ? <ReminderTime timing={initial?.timing} />
        : <TimingFields initial={initial?.timing} kind={kind} setKind={setKind} />}
      <DeliveryField initial={initial} targets={context.deliveryTargets} handler={handler} />
      <LimitsAndOptions initial={initial} once={once} />
      <div className="difm-schedule-actions difm-schedule-wide">
        <button type="submit" disabled={busy}>{initial ? 'Save changes' : 'Create schedule'}</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </section>;
}
