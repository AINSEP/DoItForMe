import { browserAccessLabel, RecipeTag, savedRecipeTitle } from './RecipePicker.tsx';
import type { TaskUi } from '../ui.ts';
import { BrowserAccessField } from './BrowserAccessField.tsx';
import { browserAccessInput, fastApiId } from '@difm/contracts';
import { useId, useState, type FormEventHandler, type ReactNode } from 'react';
import type { DesktopScheduleInput, ScheduleContext, ScheduleDelivery } from '@difm/contracts';
import { notificationSeverity } from '@difm/contracts';
import { notificationSeverityLabels } from '@difm/contracts';

import { timingInterval } from '../../core/watch-interval.ts';
import { CadenceFields, initialCadence, readCadence, type CadenceMode } from './cadence.tsx';

function entry({ form, key }: { form: FormData; key: string }) {
  return String(form.get(key) ?? '').trim();
}

// The form offers one choice for both kinds of watch.
type Handler = Exclude<DesktopScheduleInput['job']['handler'], 'watch-feed'>;
type PromptInput = Extract<DesktopScheduleInput['job'], { handler: 'run-prompt' }>['input'];
type WatchInput = Extract<DesktopScheduleInput['job'], { handler: 'watch-url' }>['input'];

type ReadJob = { form: FormData; handler: Handler; timing: DesktopScheduleInput['timing']; saved?: DesktopScheduleInput['job'] };

/** A watch from the Watches page keeps the settings this form does not show. */
function keepFeedWatch({ saved, url, timing }: Pick<ReadJob, 'saved' | 'timing'> & { url: string }): DesktopScheduleInput['job'] | undefined {
  if (saved?.handler !== 'watch-feed') return;
  const { input } = saved;
  return { ...saved, input: { ...input, url, everyMinutes: timingInterval(timing) ?? input.everyMinutes,
    fallbackUrls: url === input.url ? input.fallbackUrls : [] } };
}

function readJob({ form, handler, timing, saved }: ReadJob): DesktopScheduleInput['job'] {
  const read = (key: string) => entry({ form, key });
  if (handler === 'chat-retention') return { kind: 'model-free', handler, input: { thresholdBytes: Math.round(Number(read('threshold')) * 1_000_000_000) } };
  if (handler === 'reminder') return { kind: 'model-free', handler, input: { text: read('reminder') } };
  const url = read('url');
  const selected = read('reader');
  const watch: WatchInput = selected === 'feed' ? { url, format: 'feed' } : { url, reader: selected || undefined };
  if (handler === 'watch-url') return (watch.format && keepFeedWatch({ saved, url, timing })) ?? { kind: 'model-free', handler, input: watch };
  return { kind: 'agent', handler, input: readPrompt({ read, watch: url ? watch : undefined }) };
}

function readPrompt({ read, watch }: { read: (key: string) => string; watch?: WatchInput }): PromptInput {
  return { browserAccess: read('browserAccess') ? browserAccessInput.parse(read('browserAccess')) : undefined, engine: read('engine') || undefined, model: read('model') || undefined, templateId: read('template') || undefined,
    artifactKind: read('artifactKind') || undefined, skill: read('skill') || undefined, documentTitle: read('documentTitle') || undefined, prompt: read('prompt'), watch };
}

function readForm({ form, cadence, handler, delivery, saved }: Pick<ReadJob, 'saved'> & {
  form: FormData; cadence: Pick<DesktopScheduleInput, 'timing' | 'timezone'>; handler: Handler; delivery?: ScheduleDelivery;
}): DesktopScheduleInput {
  return {
    name: entry({ form, key: 'name' }), delivery, severity: notificationSeverity.parse(entry({ form, key: 'severity' })),
    ...cadence, enabled: form.has('enabled'), catchUp: form.has('catchUp'),
    job: readJob({ form, handler, timing: cadence.timing, saved }), limits: {
      timeMs: Number(entry({ form, key: 'seconds' })) * 1000,
      tokens: handler === 'run-prompt' ? Number(entry({ form, key: 'tokens' })) : 0, costMicros: 0,
    },
  };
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

function PromptFields({ ui, input, context, tokens, recipe }: { input?: PromptInput; context: ScheduleContext; tokens: number; recipe?: boolean } & { ui: TaskUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <EngineFields ui={ui} input={input} context={context} />
    {recipe ? <p>{t(browserAccessLabel(input?.browserAccess))}</p> : <BrowserAccessField ui={ui} initial={input?.browserAccess} />}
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
    <label>{t('Job')}<select disabled={Boolean(initial?.recipe)} value={handler} onChange={(event) => setHandler(event.currentTarget.value as Handler)}>
      <option value="chat-retention">{t('Chat retention')}</option><option value="run-prompt">{t('Run a prompt')}</option>
      <option value="watch-url">{t('Watch a URL or feed')}</option><option value="reminder">{t('Reminder')}</option>
    </select></label>
    <JobConfiguration ui={ui} key={handler} job={job} handler={handler} context={context} tokens={initial?.limits.tokens || 6144} recipe={Boolean(initial?.recipe)} />
  </>;
}

function JobConfiguration({ ui, job, handler, context, tokens, recipe }: {
  job?: DesktopScheduleInput['job']; handler: Handler; context: ScheduleContext; tokens: number; recipe?: boolean;
} & { ui: TaskUi }) {
  if (handler === 'run-prompt') return <PromptFields ui={ui} input={configuredJob(job, handler)?.input} context={context} tokens={tokens} recipe={recipe} />;
  if (handler === 'reminder') return <ReminderText ui={ui} text={configuredJob(job, handler)?.input.text} />;
  if (handler === 'watch-url') return <WatchFields ui={ui} input={savedWatch(job)} readers={context.readers} />;
  return <RetentionThreshold ui={ui} bytes={configuredJob(job, handler)?.input.thresholdBytes} />;
}

type ConfiguredJob<H extends Handler> = Extract<DesktopScheduleInput['job'], { handler: H }>;

function configuredJob<H extends Handler>(job: DesktopScheduleInput['job'] | undefined, handler: H): ConfiguredJob<H> | undefined {
  return job?.handler === handler ? job as ConfiguredJob<H> : undefined;
}

function savedWatch(job?: DesktopScheduleInput['job']): WatchInput | undefined {
  return job?.handler === 'watch-feed' ? { url: job.input.url, format: 'feed' } : configuredJob(job, 'watch-url')?.input;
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
  return initial && initialHandler(initial) === handler && handler !== 'reminder' ? 'log' : 'desktop';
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

function InitialRecipeTag({ initial, ui, titles }: { initial?: DesktopScheduleInput; ui: TaskUi; titles: ScheduleContext['recipeTitles'] }) {
  const t = ui.useT();
  return initial?.recipe ? <RecipeTag t={t} title={savedRecipeTitle(initial.recipe, titles)} /> : null;
}

function ScheduleEditorForm({ children, afterForm, onSubmit, submitLabel, submitDisabled }: {
  children: ReactNode; afterForm: ReactNode; onSubmit: FormEventHandler<HTMLFormElement>; submitLabel: string; submitDisabled: boolean;
}) {
  const formId = useId();
  return <>
    <div className="difm-dialog-body">
      <form id={formId} onSubmit={onSubmit}>{children}</form>
      {afterForm}
    </div>
    <footer className="difm-dialog-footer">
      <button className="difm-button is-primary" type="submit" form={formId} disabled={submitDisabled}>{submitLabel}</button>
    </footer>
  </>;
}

export function ScheduleEditor({ ui, initial, context, busy, error, onSave, onClose, approvals }: {
  initial?: DesktopScheduleInput; context: ScheduleContext; busy: boolean; error: string;
  onSave: (input: DesktopScheduleInput) => void; onClose: () => void;
  /** Saved by their own buttons, apart from the schedule. */
  approvals?: ReactNode;
} & { ui: TaskUi }) {
  const { Disclosure, WorkspaceDialog, useT } = ui;
  const [timed, setTimed] = useState(() => initialCadence(initial));
  const [mode, setMode] = useState<CadenceMode>(() => {
    const kind = initial?.timing.kind;
    return kind === 'once' || kind === 'cron' || kind === 'hourly' ? kind : 'timed';
  });
  const [handler, setHandler] = useState<Handler>(() => initialHandler(initial));
  const changeMode = (next: CadenceMode) => {
    if (next === 'timed' && !timed.timezone.trim()) setTimed({ ...timed, timezone: initialCadence(initial).timezone });
    setMode(next);
  };
  const changeHandler = (next: Handler) => {
    setHandler(next);
    if (next === 'reminder' || (!initial && next === 'run-prompt')) changeMode('once');
    else if (mode === 'once' && next !== 'run-prompt') changeMode('timed');
  };
  const t = useT();
  return <WorkspaceDialog title={t(initial ? 'Edit schedule' : 'New schedule')} pending={busy} iconClose onClose={onClose}>
    <div className="difm-dialog-layout"><ScheduleEditorForm onSubmit={(event) => {
      event.preventDefault();
      if (busy) return;
      const form = new FormData(event.currentTarget);
      const delivery = deliveryFrom({ form, handler, targets: context.deliveryTargets, saved: initial?.delivery });
      onSave({ ...readForm({ form, cadence: readCadence({ form, mode, timed }), handler, delivery, saved: initial?.job }), recipe: initial?.recipe });
    }} submitLabel={t(initial ? 'Save changes' : 'Create schedule')} submitDisabled={busy || (mode === 'timed' && !timed.time)}
      afterForm={<>{error && <p role="alert">{error}</p>}{approvals}</>}>
      <InitialRecipeTag initial={initial} ui={ui} titles={context.recipeTitles} />
      <fieldset className="difm-schedule-form" disabled={busy}>
        <label>{t('Name')}<input name="name" required maxLength={120} data-jini-autofocus defaultValue={initial?.name} /></label>
        <JobFields ui={ui} initial={initial} context={context} handler={handler} setHandler={changeHandler} />
        <CadenceFields ui={ui} initial={initial} mode={mode} onModeChange={changeMode} allowsOnce={handler === 'reminder' || handler === 'run-prompt'}
          defaultOnce={!initial && handler === 'run-prompt'} timed={timed} onTimedChange={setTimed} />
        <DeliveryField ui={ui} initial={initial} targets={context.deliveryTargets} handler={handler} />
        <SeverityField ui={ui} severity={initial?.severity} />
        <Disclosure defaultOpen={hasCustomOptions(initial)}>
          <LimitsAndOptions ui={ui} initial={initial} />
        </Disclosure>
      </fieldset>
    </ScheduleEditorForm></div>
  </WorkspaceDialog>;
}
