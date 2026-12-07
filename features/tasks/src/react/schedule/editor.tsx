import type { TaskUi } from '../ui.ts';
import { fastApiId } from '@difm/contracts';
import { useState } from 'react';
import type { Timing } from '@difm/scheduler';
import type { DesktopScheduleInput, ScheduleContext, ScheduleDelivery } from '@difm/contracts';
import { notificationSeverity } from '@difm/contracts';
import { notificationSeverityLabels } from '@difm/contracts';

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

type Handler = Exclude<DesktopScheduleInput['job']['handler'], 'watch-feed'>;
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
    artifactKind: read('artifactKind') || undefined, skill: read('skill') || undefined, documentTitle: read('documentTitle') || undefined, prompt: read('prompt'), watch };
}

function readForm({ form, kind, handler, delivery }: {
  form: FormData; kind: Timing['kind']; handler: Handler; delivery?: ScheduleDelivery;
}): DesktopScheduleInput {
  const once = kind === 'once';
  return {
    name: entry({ form, key: 'name' }), delivery, severity: notificationSeverity.parse(entry({ form, key: 'severity' })),
    timezone: once ? Intl.DateTimeFormat().resolvedOptions().timeZone : entry({ form, key: 'timezone' }),
    timing: kind === 'once' ? { kind, at: new Date(entry({ form, key: 'once' })).getTime() } : readTiming({ form, kind }),
    enabled: form.has('enabled'), catchUp: form.has('catchUp'),
    job: readJob({ form, handler }), limits: {
      timeMs: Number(entry({ form, key: 'seconds' })) * 1000,
      tokens: handler === 'run-prompt' ? Number(entry({ form, key: 'tokens' })) : 0, costMicros: 0,
    },
  };
}

function CadenceFields({ ui, initial, kind }: { initial?: Timing; kind: RepeatKind } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  if (kind === 'cron') return <label key="cron">{t('Cron expression')}<input name="expression" required maxLength={180}
    placeholder="0 8 * * 1-5" defaultValue={initial?.kind === 'cron' ? initial.expression : ''} />
    <small>{t('Minute, hour, day of month, month, day of week.')}</small></label>;
  if (kind === 'hourly') return <label key="minute">{t('Minute of the hour')}<input name="minute" type="number" required min={0} max={59}
    defaultValue={initial?.kind === 'hourly' ? initial.minute : 0} /></label>;
  return <label key="time">{t('Local time')}<input name="time" type="time" required defaultValue={initial && 'time' in initial ? initial.time : '08:00'} /></label>;
}

function TimingFields({ ui, initial, kind, setKind, allowsOnce }: {
  initial?: Timing; kind: Timing['kind']; setKind: (kind: Timing['kind']) => void; allowsOnce: boolean;
} & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <label>{t('Repeat')}<select value={kind} onChange={(event) => setKind(event.currentTarget.value as Timing['kind'])}>
      {allowsOnce && <option value="once">{t('Once')}</option>}
      <option value="hourly">{t('Hourly')}</option><option value="daily">{t('Daily')}</option><option value="weekdays">{t('Weekdays')}</option>
      <option value="weekly">{t('Weekly')}</option><option value="cron">{t('Advanced cron')}</option>
    </select></label>
    {kind === 'once' ? <ReminderTime ui={ui} timing={initial} /> : <CadenceFields ui={ui} initial={initial} kind={kind} />}
    {kind === 'weekly' && <label>{t('Day')}<select name="weekday" defaultValue={initial?.kind === 'weekly' ? initial.weekday : 1}>
      {days.map((day, index) => <option key={day} value={index}>{t(day)}</option>)}
    </select></label>}
  </>;
}

function WatchFields({ ui, input, readers, optional }: { input?: WatchInput; readers: ScheduleContext['readers']; optional?: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const unavailable = input?.reader && !readers.some(({ id }) => id === input.reader);
  return <>
    <label>{t(optional ? 'Public URL (optional)' : 'Public URL')}<input name="url" type="url" required={!optional} maxLength={2048} defaultValue={input?.url} /></label>
    <label>{t('Source format')}<select name="reader" defaultValue={input?.format ?? input?.reader ?? ''}>
      <option value="">{t('Page content')}</option>
      <option value="feed">{t('RSS or Atom feed')}</option>
      {unavailable && <option value={input.reader}>{t('Reader plugin unavailable')}</option>}
      {readers.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select></label>
  </>;
}

function TemplateFields({ ui, input, templates }: { input?: PromptInput; templates: ScheduleContext['templates'] } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const [template, setTemplate] = useState(input?.templateId ?? '');
  const kinds = templates.find(({ id }) => id === template)?.artifacts ?? [];
  return <>
    <label>{t('Task template (optional)')}<select name="template" value={template} onChange={(event) => setTemplate(event.currentTarget.value)}>
      <option value="">{t('Save to the run log')}</option>
      {template && !templates.some(({ id }) => id === template) && <option value={template}>{t('Template unavailable')}</option>}
      {templates.map(({ id, title, type }) => <option value={id} key={id}>{title} · {t(type)}</option>)}
    </select></label>
    {kinds.length > 0 && <label>{t('Draft kind')}<select name="artifactKind" key={template} defaultValue={input?.artifactKind ?? ''}>
      <option value="">{t('Default for this task type')}</option>
      {kinds.map((kind) => <option key={kind} value={kind}>{t(kind)}</option>)}
    </select></label>}
  </>;
}

function ScheduleModel({ ui, engine, context, current }: { engine: string; context: ScheduleContext; current?: string } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  if (engine !== fastApiId) return <label>{t('Model (optional)')}<input name="model" maxLength={128} defaultValue={current} /></label>;
  const models = context.engines.find(({ id }) => id === engine)?.models ?? [];
  const available = models.some(({ id }) => id === current);
  return <label>{t('API model')}<select name="model" required defaultValue={available ? current : ''}>
    <option value="" disabled>{t(current && !available ? 'Saved preset unavailable' : 'Choose a preset')}</option>
    {models.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
  </select></label>;
}

function EngineFields({ ui, input, context }: { input?: PromptInput; context: ScheduleContext } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const [engine, setEngine] = useState(input?.engine ?? '');
  const unavailable = engine && !context.engines.some(({ id }) => id === engine);
  return <>
    <label>{t('Engine')}<select name="engine" required value={engine} onChange={(event) => setEngine(event.target.value)}>
      <option value="" disabled>{t('Choose an engine')}</option>
      {unavailable && <option value={engine} disabled>{t('Engine unavailable')}</option>}
      {context.engines.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <ScheduleModel ui={ui} key={engine} engine={engine} context={context} current={input?.engine === engine ? input?.model : undefined} />
  </>;
}

function OutputFields({ ui, input, skills }: { input?: PromptInput; skills: ScheduleContext['skills'] } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <label>{t('Saved skill (optional)')}<select name="skill" defaultValue={input?.skill ?? ''}>
      <option value="">{t('No saved skill')}</option>
      {input?.skill && !skills?.some(({ name }) => name === input.skill) && <option value={input.skill}>{input.skill}</option>}
      {skills?.map(({ name }) => <option key={name} value={name}>{name}</option>)}
    </select></label>
    <label>{t('Office document title (optional)')}<input name="documentTitle" maxLength={120} defaultValue={input?.documentTitle} /></label>
  </>;
}

function PromptFields({ ui, input, context, tokens }: { input?: PromptInput; context: ScheduleContext; tokens: number } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <EngineFields ui={ui} input={input} context={context} />
    <label className="difm-schedule-wide">{t('Prompt')}<textarea name="prompt" required maxLength={3000} rows={4} defaultValue={input?.prompt} /></label>
    <TemplateFields ui={ui} input={input} templates={context.templates} />
    <OutputFields ui={ui} input={input} skills={context.skills} />
    <WatchFields ui={ui} input={input?.watch} readers={context.readers} optional />
    <label>{t('Reported token budget')}<input name="tokens" type="number" required min={1} max={100000} defaultValue={tokens} />
      <small>{t('The selected engine uses its own account and may report usage after generation.')}</small></label>
  </>;
}

function JobFields({ ui, initial, context, handler, setHandler }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; handler: Handler; setHandler: (handler: Handler) => void;
} & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  const job = initial?.job;
  return <>
    <label>{t('Job')}<select value={handler} onChange={(event) => setHandler(event.currentTarget.value as Handler)}>
      <option value="chat-retention">{t('Chat retention')}</option><option value="run-prompt">{t('Run a prompt')}</option>
      <option value="watch-url">{t('Watch a URL or feed')}</option><option value="reminder">{t('Reminder')}</option>
    </select></label>
    <JobConfiguration ui={ui} key={handler} job={job} handler={handler} context={context} tokens={initial?.limits.tokens || 6144} />
  </>;
}

function JobConfiguration({ ui, job, handler, context, tokens }: {
  job?: DesktopScheduleInput['job']; handler: Handler; context: ScheduleContext; tokens: number;
} & { ui: TaskUi }) {
  if (handler === 'run-prompt') return <PromptFields ui={ui} input={configuredJob(job, handler)?.input} context={context} tokens={tokens} />;
  if (handler === 'reminder') return <ReminderText ui={ui} text={configuredJob(job, handler)?.input.text} />;
  if (handler === 'watch-url') return <WatchFields ui={ui} input={configuredJob(job, handler)?.input} readers={context.readers} />;
  return <RetentionThreshold ui={ui} bytes={configuredJob(job, handler)?.input.thresholdBytes} />;
}

type ConfiguredJob<H extends Handler> = Extract<DesktopScheduleInput['job'], { handler: H }>;

function configuredJob<H extends Handler>(job: DesktopScheduleInput['job'] | undefined, handler: H): ConfiguredJob<H> | undefined {
  return job?.handler === handler ? job as ConfiguredJob<H> : undefined;
}

function ReminderText({ ui, text }: { text?: string } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <label className="difm-schedule-wide">{t('Reminder text')}
    <textarea name="reminder" required rows={3} maxLength={1000} defaultValue={text} />
  </label>;
}

function RetentionThreshold({ ui, bytes = 2_000_000_000 }: { bytes?: number } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <label>{t('Chat database threshold (GB)')}<input name="threshold" type="number" required min={0.000000001} max={1000} step="any"
    defaultValue={bytes / 1_000_000_000} />
    <small>{t('Moves the oldest unpinned, inactive chats to Trash when active chat content exceeds this threshold.')}</small></label>;
}

function hasCustomOptions(initial?: DesktopScheduleInput) {
  return Boolean(initial && (initial.catchUp || !initial.enabled || initial.limits.timeMs !== 120_000));
}

function LimitsAndOptions({ ui, initial }: { initial?: DesktopScheduleInput } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <label>{t('Time limit (seconds)')}<input name="seconds" required type="number" min={1} max={600} defaultValue={(initial?.limits.timeMs ?? 120_000) / 1000} /></label>
    <div className="difm-schedule-options">
      <label><input name="enabled" type="checkbox" defaultChecked={initial?.enabled ?? true} /> {t('Enabled')}</label>
      <label><input name="catchUp" type="checkbox" defaultChecked={initial?.catchUp ?? false} /> {t('Catch up once after wake or relaunch')}</label>
    </div>
  </>;
}

function ScheduleIdentity({ ui, initial, once }: { initial?: DesktopScheduleInput; once: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <label>{t('Name')}<input name="name" required maxLength={120} data-jini-autofocus defaultValue={initial?.name} /></label>
    {!once && <label>{t('Time zone')}<input name="timezone" list="difm-schedule-timezones" required
      defaultValue={initial?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone} /></label>}
    <datalist id="difm-schedule-timezones">{Intl.supportedValuesOf('timeZone').map((zone) => <option key={zone} value={zone} />)}</datalist>
  </>;
}

function localDateTime(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function DeliveryField({ ui, initial, targets, handler }: {
  initial?: DesktopScheduleInput; targets: ScheduleContext['deliveryTargets']; handler: Handler;
} & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  if (handler === 'chat-retention') return null;
  const saved = initial?.delivery;
  const value = defaultDelivery({ initial, handler });
  const unavailable = saved?.kind === 'channel' && !targets.some(({ pairingId }) => pairingId === saved.pairingId) ? saved : undefined;
  return <label>{t('Deliver result')}<select name="delivery" key={handler} defaultValue={value}>
    {handler !== 'reminder' && <option value="log">{t('Run log only')}</option>}
    <option value="desktop">{t('Desktop notification')}</option>
    {unavailable && <option value={unavailable.pairingId}>{t('Saved channel unavailable')}</option>}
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

function ReminderTime({ ui, timing }: { timing?: Timing } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <label>{t('Remind me at (local time)')}<input name="once" type="datetime-local" required
    defaultValue={timing?.kind === 'once' ? localDateTime(timing.at) : ''} /></label>;
}

function SeverityField({ ui, severity }: Pick<DesktopScheduleInput, 'severity'> & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <label>{t('Notification severity')}<select name="severity" defaultValue={severity ?? 'low'}>
    {notificationSeverity.options.map((value) => <option key={value} value={value}>{t(notificationSeverityLabels[value])}</option>)}
  </select></label>;
}

function initialHandler(input?: DesktopScheduleInput): Handler {
  const handler = input?.job.handler;
  return handler === 'watch-feed' ? 'watch-url' : handler ?? 'chat-retention';
}

export function ScheduleEditor({ ui, initial, context, busy, error, onSave, onClose }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; busy: boolean; error: string;
  onSave: (input: DesktopScheduleInput) => void; onClose: () => void;
} & { ui: TaskUi }) {
  const { DialogForm, Disclosure, WorkspaceDialog, useT } = ui;
  const [kind, setKind] = useState<Timing['kind']>(initial?.timing.kind ?? 'weekdays');
  const [handler, setHandler] = useState<Handler>(() => initialHandler(initial));
  const changeHandler = (next: Handler) => {
    setHandler(next);
    if (next === 'reminder') setKind('once');
    else if (kind === 'once') setKind('weekdays');
  };
  const t = useT();
  return <WorkspaceDialog title={t(initial ? 'Edit schedule' : 'New schedule')} pending={busy} iconClose onClose={onClose}>
    <DialogForm onSubmit={(event) => {
      event.preventDefault();
      if (busy) return;
      const form = new FormData(event.currentTarget);
      const delivery = deliveryFrom({ form, handler, targets: context.deliveryTargets, saved: initial?.delivery });
      onSave(readForm({ form, kind, handler, delivery }));
    }} actions={<button className="difm-button is-primary" type="submit" disabled={busy}>{t(initial ? 'Save changes' : 'Create schedule')}</button>}>
      <fieldset className="difm-schedule-form" disabled={busy}>
        <ScheduleIdentity ui={ui} initial={initial} once={kind === 'once'} />
        <JobFields ui={ui} initial={initial} context={context} handler={handler} setHandler={changeHandler} />
        <TimingFields ui={ui} initial={initial?.timing} kind={kind} setKind={setKind} allowsOnce={handler === 'reminder'} />
        <DeliveryField ui={ui} initial={initial} targets={context.deliveryTargets} handler={handler} />
        <SeverityField ui={ui} severity={initial?.severity} />
        <Disclosure defaultOpen={hasCustomOptions(initial)}>
          <LimitsAndOptions ui={ui} initial={initial} />
        </Disclosure>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}
