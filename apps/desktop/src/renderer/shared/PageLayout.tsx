import { RemixIcon } from '@jini-ai/ui';
import type { ReactNode } from 'react';
import { usePageSection } from '../components/page-section.ts';

export function PageHeading({ kicker, title, description, actions, useSection = usePageSection }: {
  kicker?: string; title: string; description?: string; actions?: ReactNode; useSection?: typeof usePageSection;
}) {
  const section = useSection();
  const eyebrow = kicker ?? section;
  return (
    <header className="difm-page-heading">
      <div>
        {eyebrow && <p className="difm-page-kicker">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="difm-page-description">{description}</p>}
      </div>
      {actions && <div className="difm-page-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="difm-empty-state">
      <span className="difm-empty-icon" aria-hidden="true"><RemixIcon name="inbox-2-line" /></span>
      <p className="difm-empty-title">{title}</p>
      {hint && <p>{hint}</p>}
      {action}
    </div>
  );
}
