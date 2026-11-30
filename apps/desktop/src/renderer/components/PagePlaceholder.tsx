import type { PageContent } from '../nav/panels.ts';

/** The empty state every page shows until it is built. */
export function PagePlaceholder({ content, description }: { content: PageContent; description: string }) {
  return (
    <section className="difm-page" aria-labelledby="difm-page-title">
      <h1 id="difm-page-title">{content.title}</h1>
      <p className="difm-page-description">{description}</p>
      <div className="difm-empty">
        <p>{content.summary}</p>
        <p className="difm-empty-note">Not built yet.</p>
      </div>
    </section>
  );
}
