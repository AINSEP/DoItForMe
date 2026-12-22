import { RemixIcon } from '@jini-ai/ui';
import { useContext, type ReactNode } from 'react';
import { ExamplePageContext, ExamplesBlock, ExamplesToggle, usePageCaption } from '../examples/ExamplesBlock.tsx';
import { useExamplesShown } from '../examples/examples-state.ts';

function headingDescriptions(caption: string | undefined, description: string | undefined, showCaption: boolean) {
  return [...new Set([showCaption ? caption : undefined, description])].filter(Boolean);
}

export function PageHeading({ title, description, actions, showCaption = true, useCaption = usePageCaption, useShown = useExamplesShown }: {
  title: string; description?: string; actions?: ReactNode; showCaption?: boolean;
  useCaption?: typeof usePageCaption; useShown?: typeof useExamplesShown;
}) {
  // A plain one-line caption saying what the page holds comes first; the page's own description follows.
  const caption = useCaption();
  const showExamples = useShown(useContext(ExamplePageContext));
  return (<>
    <header className="difm-page-heading">
      <div>
        <h1>{title}</h1>
        {headingDescriptions(caption, description, showCaption).map((line) => <p key={line} className="difm-page-description">{line}</p>)}
      </div>
      <div className="difm-page-actions">{actions}<ExamplesToggle /></div>
    </header>
    {showExamples && <ExamplesBlock rank="heading" />}
  </>);
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="difm-empty-state">
      <span className="difm-empty-icon" aria-hidden="true"><RemixIcon name="inbox-2-line" /></span>
      <p className="difm-empty-title">{title}</p>
      {hint && <p>{hint}</p>}
      {action}
      <ExamplesBlock rank="empty" />
    </div>
  );
}
