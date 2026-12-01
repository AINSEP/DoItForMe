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

function readJob({ form, agent }: { form: FormData; agent: boolean }): DesktopScheduleInput['job'] {
  const read = (key: string) => entry({ form, key });
  if (!agent) return { kind: 'model-free', handler: 'chat-retention', input: { thresholdBytes: Math.round(Number(read('threshold')) * 1_000_000_000) } };
  const board = read('board');
  return { kind: 'agent', handler: 'task-template', input: { templateId: read('template'), model: read('model'), prompt: read('prompt'), ...(board ? { board } : {}) } };
}

function readForm({ form, kind, agent }: { form: FormData; kind: Timing['kind']; agent: boolean }): DesktopScheduleInput {
  return {
    name: entry({ form, key: 'name' }), timezone: entry({ form, key: 'timezone' }),
    timing: readTiming({ form, kind }), enabled: form.has('enabled'), catchUp: form.has('catchUp'),
    job: readJob({ form, agent }), limits: {
      timeMs: Number(entry({ form, key: 'seconds' })) * 1000, tokens: agent ? Number(entry({ form, key: 'tokens' })) : 0, costMicros: 0,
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

type AgentJob = Extract<DesktopScheduleInput['job'], { kind: 'agent' }>;
function AgentFields({ input, templates, tokens }: {
  input?: AgentJob['input']; templates: ScheduleContext['templates']; tokens: number;
}) {
  const templateMissing = input && !templates.some(({ id }) => id === input.templateId);
  return <>
    <label>Existing task to copy<select name="template" required defaultValue={input?.templateId ?? ''}>
      <option value="" disabled>Choose a task</option>
      {templateMissing && <option value={input.templateId} disabled>Template unavailable</option>}
      {templates.map(({ id, title, type }) => <option value={id} key={id}>{title} · {type}</option>)}
    </select></label>
    <label>Local Ollama model<input name="model" required maxLength={100} defaultValue={input?.model} />
      <small>Use an installed model on local Ollama with cloud features disabled.</small></label>
    <label>Public Greenhouse board name (optional)<input name="board" maxLength={80}
      defaultValue={input?.board} /><small>Reads unseen postings from this board for the draft.</small></label>
    <label className="difm-schedule-wide">Instructions<textarea name="prompt" required maxLength={3000} rows={4} defaultValue={input?.prompt} /></label>
    <label>Token budget<input name="tokens" type="number" required min={4608} max={6144}
      defaultValue={tokens} /><small>Hosted spend limit is $0.</small></label>
  </>;
}

function JobFields({ initial, templates, agent, setAgent }: {
  initial?: DesktopScheduleInput; templates: ScheduleContext['templates']; agent: boolean; setAgent: (agent: boolean) => void;
}) {
  const job = initial?.job;
  return <>
    <label>Job<select value={agent ? 'agent' : 'retention'} onChange={(event) => setAgent(event.currentTarget.value === 'agent')}>
      <option value="retention">Chat retention</option><option value="agent">Run from a task template</option>
    </select></label>
    {agent ? <AgentFields templates={templates} input={job?.kind === 'agent' ? job.input : undefined}
      tokens={initial?.limits.tokens || 6144} /> :
      <label>Chat database threshold (GB)<input name="threshold" type="number" required min={0.000000001} max={1000} step="any"
        defaultValue={job?.kind === 'model-free' ? job.input.thresholdBytes / 1_000_000_000 : 2} />
        <small>Permanently removes the oldest unpinned, inactive chats to free space for reuse.</small></label>}
  </>;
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

export function ScheduleEditor({ initial, templates, busy, onSave, onClose }: {
  initial?: DesktopScheduleInput; templates: ScheduleContext['templates']; busy: boolean;
  onSave: (input: DesktopScheduleInput) => void; onClose: () => void;
}) {
  const [kind, setKind] = useState<Timing['kind']>(initial?.timing.kind ?? 'weekdays');
  const [agent, setAgent] = useState(initial?.job.kind === 'agent');
  return <section className="difm-schedule-card" aria-label="Schedule editor">
    <h2>{initial ? 'Edit schedule' : 'New schedule'}</h2>
    <form className="difm-schedule-form" onSubmit={(event) => {
      event.preventDefault();
      onSave(readForm({ form: new FormData(event.currentTarget), kind, agent }));
    }}>
      <ScheduleIdentity initial={initial} />
      <TimingFields initial={initial?.timing} kind={kind} setKind={setKind} />
      <JobFields initial={initial} templates={templates} agent={agent} setAgent={setAgent} />
      <LimitsAndOptions initial={initial} />
      <div className="difm-schedule-actions difm-schedule-wide">
        <button type="submit" disabled={busy}>{initial ? 'Save changes' : 'Create schedule'}</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  </section>;
}
