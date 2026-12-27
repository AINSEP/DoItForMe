import { SchemaForm } from '@jini-ai/canvas/settings-form';
import { viewKey, type ViewDraft } from '@difm/contracts';
import { useState } from 'react';
import type { Translate } from '../types.ts';

type Params = ViewDraft['params'];

function parameterProperties(params: Params) {
  return Object.fromEntries(Object.entries(params).flatMap(([name, value]) => {
    const type = typeof value;
    const singleLine = typeof value === 'string' && !/[\r\n\u2028\u2029]/u.test(value);
    return viewKey.safeParse(name).success && (singleLine || type === 'number' || type === 'boolean')
      ? [[name, { title: name, type }]] : [];
  }));
}

export function hasEditablePageParameters(params: Params) {
  return Object.keys(parameterProperties(params)).length > 0;
}

export function pageParameterProblem(form: HTMLFormElement) {
  if (form.querySelector('[data-missing-page-number="true"]')) return 'Enter a valid number in Page settings.';
}

/** Draw existing scalar settings that page.update can address with setParam. */
export function PageParameterFields({ params, change, t }: {
  params: Params; change(params: Params): void; t: Translate;
}) {
  const [cleared, setCleared] = useState(new Map<string, number>());
  // Keep the numeric schema and JSON draft intact while the input is empty.
  // A replacement from the JSON editor takes precedence over the empty input.
  const missing = new Map([...cleared].filter(([name, previous]) => params[name] === previous));
  if (missing.size !== cleared.size) setCleared(missing);
  const values = { ...params };
  for (const name of missing.keys()) delete values[name];

  const properties = parameterProperties(params);
  const names = Object.keys(properties);
  if (!names.length) return null;
  return <fieldset className="difm-block-fields" data-missing-page-number={missing.size > 0 || undefined}>
    <legend>{t('Page settings')}</legend>
    <SchemaForm schema={{ type: 'object', properties, required: names }} value={values} translate={t}
      onChange={(next, { path: [name] }) => {
        if (typeof name !== 'string') return;
        const value = next[name];
        const previous = params[name];
        if (typeof previous === 'number') {
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            setCleared(new Map(missing).set(name, previous));
            return;
          }
          if (missing.delete(name)) setCleared(missing);
        }
        if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
          change({ ...params, [name]: value });
        }
      }} />
  </fieldset>;
}
