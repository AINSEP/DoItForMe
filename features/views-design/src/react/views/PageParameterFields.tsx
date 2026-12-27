import { SchemaForm } from '@jini-ai/canvas/settings-form';
import { viewKey, type ViewDraft } from '@difm/contracts';
import type { Translate } from '../types.ts';

type Params = ViewDraft['params'];

function parameterProperties(params: Params) {
  return Object.fromEntries(Object.entries(params).flatMap(([name, value]) => {
    const type = typeof value;
    return viewKey.safeParse(name).success && (type === 'string' || type === 'number' || type === 'boolean')
      ? [[name, { title: name, type }]] : [];
  }));
}

export function hasEditablePageParameters(params: Params) {
  return Object.keys(parameterProperties(params)).length > 0;
}

/** Draw existing scalar settings that page.update can address with setParam. */
export function PageParameterFields({ params, change, t }: {
  params: Params; change(params: Params): void; t: Translate;
}) {
  const properties = parameterProperties(params);
  const names = Object.keys(properties);
  if (!names.length) return null;
  return <fieldset className="difm-block-fields">
    <legend>{t('Page settings')}</legend>
    <SchemaForm schema={{ type: 'object', properties, required: names }} value={params} translate={t}
      onChange={(next, { path: [name] }) => {
        if (typeof name !== 'string') return;
        const value = next[name];
        if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
          change({ ...params, [name]: value });
        }
      }} />
  </fieldset>;
}
