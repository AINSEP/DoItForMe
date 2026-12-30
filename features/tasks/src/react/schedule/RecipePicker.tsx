import { useState, type ReactNode } from 'react';
import { allowOncePromptJobs, defaultBrowserAccess, recipeRepeat, recipeWeekday,
  type RecipeCatalogEntry, type RecipeProvenance, type RecipeSlot, type RecipeValues } from '@difm/contracts';
import type { TaskUi, Translate } from '../ui.ts';

const labels = { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', once: 'Once',
  sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };

export function browserAccessLabel(access: string = defaultBrowserAccess) {
  return access === 'none' ? 'No browser access' : access === 'full' ? 'Full browser access' : 'Read-only browser';
}

export function savedRecipeTitle(recipe: RecipeProvenance, titles?: Record<string, string>) {
  return titles?.[`${recipe.source}/${recipe.id}`] ?? recipe.id;
}

export function RecipeTag({ t, title }: { t: Translate; title: string }) {
  return <span className="difm-schedule-badge">{t('From recipe: {title}', { title: t(title) })}</span>;
}

function disabledLabel(t: Translate, disabled: NonNullable<RecipeCatalogEntry['disabled']>) {
  return t(disabled.reason === 'plugin' ? 'Turn on {plugin} to use this recipe.' : 'Connect {plugin} so the required read tools are available.',
    { plugin: disabled.plugin });
}

function RecipeField({ slot, value, required, t, onChange }: {
  slot: RecipeSlot; value: string | number | undefined; required: boolean; t: Translate; onChange: (value: string | number) => void;
}) {
  if (slot.type === 'repeat' || slot.type === 'weekday') {
    const options = slot.type === 'repeat' ? recipeRepeat.options.filter((kind) => allowOncePromptJobs || kind !== 'once') : recipeWeekday.options;
    return <select value={value ?? ''} required={required} onChange={(event) => onChange(event.currentTarget.value)}>
      <option value="">—</option>
      {options.map((option) => <option key={option} value={option}>{t(labels[option])}</option>)}
    </select>;
  }
  return <SlotInput slot={slot} value={value} required={required} onChange={onChange} />;
}

function SlotInput({ slot, value, required, onChange }: Omit<Parameters<typeof RecipeField>[0], 't'>) {
  return <input type={slot.type === 'count' ? 'number' : slot.type} value={value ?? ''} required={required}
    min={slot.type === 'count' ? slot.min : undefined} max={slot.type === 'count' ? slot.max : undefined}
    maxLength={slot.type === 'text' ? slot.maxLength : slot.type === 'url' ? 2048 : undefined}
    onChange={(event) => onChange(slot.type === 'count' && event.currentTarget.value !== ''
      ? event.currentTarget.valueAsNumber : event.currentTarget.value)} />;
}

function readTemplate(value: string | undefined, values: RecipeValues) {
  return value?.replace(/\{\{([a-z][a-zA-Z0-9_]*)\}\}/gu, (_match, key: string) => String(values[key] ?? '')) ?? '';
}

function RecipeForm({ ui, entry, busy, timeZone, preview, back, error }: {
  ui: TaskUi; entry: RecipeCatalogEntry; busy: boolean; timeZone: string; preview: (recipeId: string, values: RecipeValues) => void;
  back: ReactNode; error: ReactNode;
}) {
  const { DialogForm, usePluginText } = ui;
  const t = usePluginText(entry.i18n);
  const { recipe } = entry;
  const [values, setValues] = useState<RecipeValues>(() => Object.fromEntries(recipe.slots.flatMap(({ key, default: value }) =>
    value === undefined ? [] : [[key, value]])));
  const kind = readTemplate(recipe.template.timing.kind, values);
  const time = readTemplate(recipe.template.timing.time, values);
  const weekday = readTemplate(recipe.template.timing.day, values);
  const day = readTemplate(recipe.template.timing.date, values);
  const urls = recipe.slots.flatMap(({ type, key }) => {
    if (type !== 'url') return [];
    const url = String(values[key]);
    return URL.canParse(url) ? [new URL(url).hostname] : [];
  });
  const summary = kind === 'once' ? t('Once · {date} at {time}', { date: day || '—', time: time || '—' })
    : kind === 'weekly' ? t('{day} at {time}', { day: weekday in labels ? t(labels[weekday as keyof typeof labels]) : '—', time })
    : t(kind === 'weekdays' ? 'Weekdays at {time}' : 'Daily at {time}', { time: time || '—' });
  return <DialogForm onSubmit={(event) => {
    event.preventDefault();
    preview(recipe.id, Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '')));
  }} actions={<button className="difm-button is-primary" type="submit" disabled={busy}>{t('Preview')}</button>}>
    {back}
    <fieldset className="difm-schedule-form" disabled={busy}>
      {recipe.slots.filter(({ type }) => (type !== 'date' || kind === 'once') && (type !== 'weekday' || kind === 'weekly'))
        .map((slot) => <label key={slot.key}>{t(slot.label)}
          <RecipeField slot={slot} value={values[slot.key]} required={slot.required || (kind === 'once' && slot.type === 'date')} t={t}
            onChange={(value) => setValues((previous) => ({ ...previous, [slot.key]: value }))} />
        </label>)}
    </fieldset>
    <p aria-live="polite">{[summary, timeZone, ...urls.map((host) => t('Reads {host}', { host })),
      t(browserAccessLabel(recipe.template.browserAccess))].join(' · ')}</p>
    {error}
  </DialogForm>;
}

function RecipeChoice({ ui, entry, choose }: { ui: TaskUi; entry: RecipeCatalogEntry; choose: () => void }) {
  const { Glyph, usePluginText } = ui;
  const t = usePluginText(entry.i18n);
  const { recipe, disabled } = entry;
  const reason = disabled && disabledLabel(t, disabled);
  const description = reason ?? t(recipe.description);
  return <li><button type="button" className="difm-button difm-recipe-choice" disabled={!entry.enabled} onClick={choose} title={description}>
    <Glyph name={recipe.icon} />
    <strong>{t(recipe.title)}</strong>
    <span className="difm-schedule-ellipsis">{description}</span>
    <span className="difm-schedule-badge">{t(entry.sourceLabel)}</span>
  </button></li>;
}

export function RecipePicker({ ui, entries, busy, error, timeZone, close, preview }: {
  ui: TaskUi; entries: RecipeCatalogEntry[]; busy: boolean; error?: string; timeZone: string;
  close: () => void; preview: (id: string, values: RecipeValues) => void;
}) {
  const { IconButton, WorkspaceDialog, usePluginText } = ui;
  const [selected, select] = useState<string>();
  const entry = entries.find(({ recipe }) => recipe.id === selected);
  const t = usePluginText(entry?.i18n);
  return <WorkspaceDialog title={entry ? t(entry.recipe.title) : t('From a recipe')} pending={busy} iconClose onClose={close}>
    {entry?.enabled ? <RecipeForm key={entry.recipe.id} ui={ui} entry={entry} busy={busy} timeZone={timeZone} preview={preview}
      back={<IconButton label={t('Back to recipes')} icon="arrow-left-line" disabled={busy} onClick={() => select(undefined)} />}
      error={error && <p role="alert">{t(error)}</p>} />
      : <div className="difm-dialog-body">
        <ul className="difm-schedule-plain difm-recipe-list">{entries.map((entry) => <RecipeChoice key={entry.recipe.id} ui={ui} entry={entry}
          choose={() => select(entry.recipe.id)} />)}</ul>
        {error && <p role="alert">{t(error)}</p>}
      </div>}
  </WorkspaceDialog>;
}
