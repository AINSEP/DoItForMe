import { SchemaForm } from '@jini-ai/canvas/settings-form';
import { useState } from 'react';
import type { ViewBinding, ViewDraft, ViewNode } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { blockSchema, dataPort, fieldSchemaFor, ruleProblems, type BlockSources } from './block-schema.ts';

/** One component's settings as fields. Both editors draw it, over their own draft. */
export function BlockFields({ node, props, bindings, params, sources, t, change }: {
  node: Pick<ViewNode, 'id' | 'component'>; props: ViewDraft['params']; bindings: ViewBinding[]; params: ViewDraft['params'];
  sources: BlockSources; t: Translate; change(next: { props: ViewDraft['params']; bindings: ViewBinding[] }): void;
}) {
  const { id, component } = node;
  const [opened] = useState(props);
  const fieldSchema = fieldSchemaFor({ component, props, opened, widgets: sources.widgets });
  /** A fixed value kept in a binding stays in the field when the binding goes. */
  const rebind = (next: ViewBinding[]) => {
    const kept = bindings.flatMap((binding) => binding.source.kind === 'literal' && !next.some(({ slot }) => slot === binding.slot)
      ? [[binding.slot, binding.source.value] as const] : []);
    change({ props: { ...props, ...Object.fromEntries(kept) }, bindings: next });
  };
  const { ImageField } = sources;
  const reference = props['reference'];
  const pickable = component === 'Image' && ImageField && typeof reference === 'string' && !bindings.some(({ slot }) => slot === 'reference');
  return <div className={pickable ? 'difm-block-fields is-image' : 'difm-block-fields'}>
    {pickable && <ImageField reference={reference} alt={String(props['alt'] ?? '')}
      choose={(next) => change({ props: { ...props, reference: next }, bindings })} />}
    <SchemaForm schema={blockSchema(component)} value={props} translate={t}
      onChange={(next) => change({ props: next as ViewDraft['params'], bindings })}
      schemaFor={(field) => {
        // SchemaForm uses a multiline placeholder to show a textarea even before text is entered.
        if (component === 'Markdown' && field.path.length === 1 && field.path[0] === 'text') {
          return { ...field.schema, default: `# ${t('Heading')}\n\n${t('Enter Markdown here.')}` };
        }
        return fieldSchema(field);
      }}
      validate={(value) => ruleProblems({ component, props: value as ViewDraft['params'], bindings })}
      bindings={dataPort({ node: id, component, bindings, params, listTools: sources.listTools, t, change: rebind })} />
    {component === 'Widget' && <WidgetBindings node={id} bindings={bindings} t={t} change={(next) => change({ props, bindings: next })} />}
  </div>;
}

function parsedList(text: string): Omit<ViewBinding, 'node'>[] | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value as Omit<ViewBinding, 'node'>[] : undefined;
  } catch (error) {
    // Half-typed text is expected while editing; anything else is a fault.
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** A widget declares its binding slots apart from its settings, and Jini has no data picker without a typed field,
 *  so these stay text. The text is the draft here: `data-unparsed` blocks saving while it does not parse. */
function WidgetBindings({ node, bindings, t, change }: {
  node: string; bindings: ViewBinding[]; t: Translate; change(bindings: ViewBinding[]): void;
}) {
  const [text, setText] = useState(() => JSON.stringify(bindings.map(({ node: _node, ...binding }) => binding), null, 2));
  return <details><summary>{t('Widget data bindings')}</summary>
    <label>{t('Bindings')} <textarea rows={8} spellCheck={false} value={text} data-unparsed={parsedList(text) ? undefined : 'true'}
      onChange={(event) => {
        setText(event.currentTarget.value);
        const next = parsedList(event.currentTarget.value);
        if (next) change(next.map((binding) => ({ ...binding, node })));
      }} /></label>
    <p>{t('Use the widget’s declared binding slots.')}</p>
  </details>;
}
