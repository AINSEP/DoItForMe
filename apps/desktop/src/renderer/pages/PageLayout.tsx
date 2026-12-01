import { RemixIcon } from '@jini-ai/ui';
import type { ReactNode } from 'react';

export function PageHeading({ kicker, title, description, actions }: {
  kicker?: string; title: string; description?: string; actions?: ReactNode;
}) {
  return (
    <header className="difm-page-heading">
      <div>
        {kicker && <p className="difm-page-kicker">{kicker}</p>}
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
