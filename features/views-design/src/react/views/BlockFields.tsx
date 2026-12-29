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
  return <div className="difm-block-fields">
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
      bindings={dataPort({ node: id, component, bindings, params, listTools: sources.listTools, t, change: (next) => change({ props, bindings: next }) })} />
  </div>;
}
