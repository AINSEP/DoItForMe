import { DEFAULT_SCHEDULE_KINDS, RecurringSchedulePicker } from '@jini-ai/ui';
import type { DesktopScheduleInput } from '@difm/contracts';
import type { ComponentProps, KeyboardEvent } from 'react';
import type { TaskUi } from '../ui.ts';
import './cadence.css';

export type CadenceMode = 'once' | 'hourly' | 'timed' | 'cron';
type Timed = Extract<ComponentProps<typeof RecurringSchedulePicker>['value'], { time: string }>;
type ScheduleCadence = Pick<DesktopScheduleInput, 'timing' | 'timezone'>;

const timedKinds = DEFAULT_SCHEDULE_KINDS.filter(({ kind }) => kind === 'daily' || kind === 'weekdays' || kind === 'weekly');
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const knownTimezones = Intl.supportedValuesOf('timeZone');

export function initialCadence(initial?: DesktopScheduleInput): Timed {
  const timing = initial?.timing;
  const timezone = initial?.timezone ?? localZone();
  if (timing?.kind === 'weekly') {
    // The schedule contract validates Sunday=0 through Saturday=6.
    return { ...timing, weekday: timing.weekday as Extract<Timed, { kind: 'weekly' }>['weekday'], timezone };
  }
  if (timing?.kind === 'daily' || timing?.kind === 'weekdays') return { ...timing, timezone };
  return { kind: 'weekdays', time: '08:00', timezone };
}

export function readCadence({ form, mode, timed }: { form: FormData; mode: CadenceMode; timed: Timed }): ScheduleCadence {
  const read = (key: string) => String(form.get(key) ?? '').trim();
  if (mode === 'once') return { timezone: localZone(), timing: { kind: mode, at: new Date(read('once')).getTime() } };
  if (mode === 'hourly') return { timezone: read('timezone'), timing: { kind: mode, minute: Number(read('minute')) } };
  if (mode === 'cron') return { timezone: read('timezone'), timing: { kind: mode, expression: read('expression') } };
  const { timezone, ...timing } = timed;
  return { timezone: timezone.trim(), timing };
}

function localDateTime(at: number) {
  const date = new Date(at);
  return new Date(at - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function nextLocalHour() {
  const date = new Date();
  return localDateTime(date.setHours(date.getHours() + 1, 0, 0, 0));
}

function onceFieldValue(timing: DesktopScheduleInput['timing'] | undefined, defaultOnce: boolean) {
  if (timing?.kind === 'once') return localDateTime(timing.at);
  return defaultOnce ? nextLocalHour() : '';
}

function SpecialCadenceFields({ ui, initial, mode, timezone, onTimezoneChange, defaultOnce }: {
  ui: TaskUi; initial?: DesktopScheduleInput; mode: Exclude<CadenceMode, 'timed'>; timezone: string; defaultOnce: boolean;
  onTimezoneChange: (timezone: string) => void;
}) {
  const t = ui.useT();
  const timing = initial?.timing;
  if (mode === 'once') return <label>{t('Run at (local time)')}
    <input key={defaultOnce ? 'prompt' : 'scheduled'} name="once" type="datetime-local" required defaultValue={onceFieldValue(timing, defaultOnce)} />
  </label>;
  return <>
    {mode === 'hourly' ? <label>{t('Minute of the hour')}<input name="minute" type="number" required min={0} max={59}
      defaultValue={timing?.kind === 'hourly' ? timing.minute : 0} /></label>
      : <label>{t('Cron expression')}<input name="expression" required maxLength={180}
        placeholder="0 8 * * 1-5" defaultValue={timing?.kind === 'cron' ? timing.expression : ''} />
        <small>{t('Minute, hour, day of month, month, day of week.')}</small></label>}
    <label>{t('Time zone')}<input name="timezone" list="difm-schedule-timezones" required value={timezone}
      onChange={(event) => onTimezoneChange(event.currentTarget.value)} /></label>
    <datalist id="difm-schedule-timezones">{knownTimezones.map((zone) => <option key={zone} value={zone} />)}</datalist>
  </>;
}

function keepPopoverKeys(event: KeyboardEvent<HTMLDivElement>) {
  const expanded = event.currentTarget.querySelector('[aria-expanded="true"]');
  // Let Jini dismiss on Escape without also closing the native dialog. Enter in a field must not submit the outer form.
  if (expanded && (event.key === 'Escape' || (event.key === 'Enter' && event.target instanceof HTMLInputElement))) {
    event.preventDefault();
    if (event.key === 'Escape' && expanded instanceof HTMLButtonElement) expanded.focus();
  }
}

export function CadenceFields({ ui, mode, onModeChange, allowsOnce, timed, onTimedChange, initial, defaultOnce }: {
  ui: TaskUi; mode: CadenceMode; onModeChange: (mode: CadenceMode) => void; allowsOnce: boolean; defaultOnce: boolean;
  timed: Timed; onTimedChange: (value: Timed) => void; initial?: DesktopScheduleInput;
}) {
  const { useT } = ui;
  const t = useT();
  const timezones = [...new Set([timed.timezone, localZone(), 'UTC', ...knownTimezones])].filter(Boolean);
  return <>
    <label>{t('Repeat')}<select value={mode} onChange={(event) => onModeChange(event.currentTarget.value as CadenceMode)}>
      {allowsOnce && <option value="once">{t('Once')}</option>}
      <option value="hourly">{t('Hourly')}</option><option value="timed">{t('Daily or weekly')}</option>
      <option value="cron">{t('Advanced cron')}</option>
    </select></label>
    {mode === 'timed' ? <div className="difm-timed-cadence" onKeyDown={keepPopoverKeys}>
      <RecurringSchedulePicker value={timed} kinds={timedKinds} timezones={timezones} useTHook={useT}
        onChange={(value) => { if ('time' in value) onTimedChange(value); }} />
      {!timed.time && <p role="status">{t('Choose a local time.')}</p>}
    </div> : <SpecialCadenceFields key={mode} defaultOnce={defaultOnce} ui={ui} mode={mode} initial={initial} timezone={timed.timezone}
      onTimezoneChange={(timezone) => onTimedChange({ ...timed, timezone })} />}
  </>;
}
