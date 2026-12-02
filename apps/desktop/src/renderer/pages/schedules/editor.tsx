import { useState } from 'react';
import { useT } from '@jini-ai/ui';
import { DialogForm, WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';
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
  const t = useT();
  if (kind === 'cron') return <label key="cron">{t('Cron expression')}<input name="expression" required maxLength={180}
    placeholder="0 8 * * 1-5" defaultValue={initial?.kind === 'cron' ? initial.expression : ''} />
    <small>{t('Minute, hour, day of month, month, day of week.')}</small></label>;
  if (kind === 'hourly') return <label key="minute">{t('Minute of the hour')}<input name="minute" type="number" required min={0} max={59}
    defaultValue={initial?.kind === 'hourly' ? initial.minute : 0} /></label>;
  return <label key="time">{t('Local time')}<input name="time" type="time" required defaultValue={initial && 'time' in initial ? initial.time : '08:00'} /></label>;
}

function TimingFields({ initial, kind, setKind }: { initial?: Timing; kind: Timing['kind']; setKind: (kind: Timing['kind']) => void }) {
  const t = useT();
  return <>
    <label>{t('Repeat')}<select value={kind} onChange={(event) => setKind(event.currentTarget.value as Timing['kind'])}>
      <option value="hourly">{t('Hourly')}</option><option value="daily">{t('Daily')}</option><option value="weekdays">{t('Weekdays')}</option>
      <option value="weekly">{t('Weekly')}</option><option value="cron">{t('Advanced cron')}</option>
    </select></label>
    <CadenceFields initial={initial} kind={kind} />
    {kind === 'weekly' && <label>{t('Day')}<select name="weekday" defaultValue={initial?.kind === 'weekly' ? initial.weekday : 1}>
      {days.map((day, index) => <option key={day} value={index}>{t(day)}</option>)}
    </select></label>}
  </>;
}

function WatchFields({ input, readers, optional }: { input?: WatchInput; readers: ScheduleContext['readers']; optional?: boolean }) {
  const t = useT();
  const unavailable = input?.reader && !readers.some(({ id }) => id === input.reader);
  return <>
    <label>{t(optional ? 'Public URL (optional)' : 'Public URL')}<input name="url" type="url" required={!optional} maxLength={2048} defaultValue={input?.url} /></label>
    {(readers.length > 0 || unavailable) && <label>{t('Feed reader')}<select name="reader" defaultValue={input?.reader ?? ''}>
      <option value="">{t('Page content')}</option>
      {unavailable && <option value={input.reader}>{t('Reader plugin unavailable')}</option>}
      {readers.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select></label>}
  </>;
}

function TemplateFields({ input, templates }: { input?: PromptInput; templates: ScheduleContext['templates'] }) {
  const t = useT();
  const [template, setTemplate] = useState(input?.templateId ?? '');
  const kinds = templates.find(({ id }) => id === template)?.artifacts ?? [];
  return <>
    <label>{t('Task template (optional)')}<select name="template" value={template} onChange={(event) => setTemplate(event.currentTarget.value)}>
      <option value="">{t('Save to the run log')}</option>
      {template && !templates.some(({ id }) => id === template) && <option value={template}>{t('Template unavailable')}</option>}
      {templates.map(({ id, title, type }) => <option value={id} key={id}>{title} · {type}</option>)}
    </select></label>
    {kinds.length > 0 && <label>{t('Draft kind')}<select name="artifactKind" key={template} defaultValue={input?.artifactKind ?? ''}>
      <option value="">{t('Default for this task type')}</option>
      {kinds.map((kind) => <option key={kind}>{kind}</option>)}
    </select></label>}
  </>;
}

function PromptFields({ input, context, tokens }: { input?: PromptInput; context: ScheduleContext; tokens: number }) {
  const t = useT();
  return <>
    <label>{t('Engine')}<select name="engine" required defaultValue={input?.engine ?? ''}>
      <option value="" disabled>{t('Choose an engine')}</option>
      {input?.engine && !context.engines.some(({ id }) => id === input.engine) && <option value={input.engine} disabled>{t('Engine')} unavailable</option>}
      {context.engines.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <label>{t('Model (optional)')}<input name="model" maxLength={128} defaultValue={input?.model} /></label>
    <label className="difm-schedule-wide">{t('Prompt')}<textarea name="prompt" required maxLength={3000} rows={4} defaultValue={input?.prompt} /></label>
    <TemplateFields input={input} templates={context.templates} />
    <WatchFields input={input?.watch} readers={context.readers} optional />
    <label>{t('Reported token budget')}<input name="tokens" type="number" required min={1} max={100000} defaultValue={tokens} />
      <small>{t('The selected engine uses its own account and may report usage after generation.')}</small></label>
  </>;
}

function JobFields({ initial, context, handler, setHandler }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; handler: Handler; setHandler: (handler: Handler) => void;
}) {
  const t = useT();
  const job = initial?.job;
  return <>
    <label>{t('Job')}<select value={handler} onChange={(event) => setHandler(event.currentTarget.value as Handler)}>
      <option value="chat-retention">{t('Chat retention')}</option><option value="run-prompt">{t('Run a prompt')}</option>
      <option value="watch-url">{t('Watch a URL or feed')}</option>
    </select></label>
    <JobConfiguration key={handler} job={job} handler={handler} context={context} tokens={initial?.limits.tokens || 6144} />
  </>;
}

function JobConfiguration({ job, handler, context, tokens }: {
  job?: DesktopScheduleInput['job']; handler: Handler; context: ScheduleContext; tokens: number;
}) {
  const t = useT();
  if (handler === 'run-prompt') return <PromptFields input={job?.handler === handler ? job.input : undefined} context={context} tokens={tokens} />;
  if (handler === 'watch-url') return <WatchFields input={job?.handler === handler ? job.input : undefined} readers={context.readers} />;
  return <label>{t('Chat database threshold (GB)')}<input name="threshold" type="number" required min={0.000000001} max={1000} step="any"
    defaultValue={job?.handler === handler ? job.input.thresholdBytes / 1_000_000_000 : 2} />
    <small>{t('Permanently removes the oldest unpinned, inactive chats to free space for reuse.')}</small></label>;
}

function LimitsAndOptions({ initial }: { initial?: DesktopScheduleInput }) {
  const t = useT();
  return <>
    <label>{t('Time limit (seconds)')}<input name="seconds" required type="number" min={1} max={600} defaultValue={(initial?.limits.timeMs ?? 120_000) / 1000} /></label>
    <div className="difm-schedule-options">
      <label><input name="enabled" type="checkbox" defaultChecked={initial?.enabled ?? true} /> {t('Enabled')}</label>
      <label><input name="catchUp" type="checkbox" defaultChecked={initial?.catchUp ?? true} /> {t('Run once on launch after missed runs')}</label>
    </div>
  </>;
}

function ScheduleIdentity({ initial }: { initial?: DesktopScheduleInput }) {
  const t = useT();
  return <>
    <label>{t('Name')}<input name="name" required maxLength={120} data-jini-autofocus defaultValue={initial?.name} /></label>
    <label>{t('Time zone')}<input name="timezone" list="difm-schedule-timezones" required
      defaultValue={initial?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} /></label>
    <datalist id="difm-schedule-timezones">{Intl.supportedValuesOf('timeZone').map((zone) => <option key={zone} value={zone} />)}</datalist>
  </>;
}

export function ScheduleEditor({ initial, context, busy, error, onSave, onClose }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; busy: boolean; error: string;
  onSave: (input: DesktopScheduleInput) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Timing['kind']>(initial?.timing.kind ?? 'weekdays');
  const [handler, setHandler] = useState<Handler>(initial?.job.handler ?? 'chat-retention');
  const t = useT();
  return <WorkspaceDialog title={t(initial ? 'Edit schedule' : 'New schedule')} pending={busy} onClose={onClose}>
    <DialogForm onSubmit={(event) => {
      event.preventDefault();
      if (!busy) onSave(readForm({ form: new FormData(event.currentTarget), kind, handler }));
    }} actions={<>
      <button className="difm-button" type="button" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
      <button className="difm-button is-primary" type="submit" disabled={busy}>{t(initial ? 'Save changes' : 'Create schedule')}</button>
    </>}>
      <fieldset className="difm-schedule-form" disabled={busy}>
        <ScheduleIdentity initial={initial} />
        <TimingFields initial={initial?.timing} kind={kind} setKind={setKind} />
        <JobFields initial={initial} context={context} handler={handler} setHandler={setHandler} />
        <LimitsAndOptions initial={initial} />
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}
