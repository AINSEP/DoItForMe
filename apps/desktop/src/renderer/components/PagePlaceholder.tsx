import { useT } from '@jini-ai/ui';
import type { PageContent } from '../nav/panels.ts';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';

export function PagePlaceholder({ content, description }: { content: PageContent; description: string }) {
  const t = useT();
  return <section className="difm-page">
    <PageHeading title={t(content.title)} description={t(description)} />
    <EmptyState title={t('Coming soon')} hint={content.summary ? t(content.summary) : undefined} />
  </section>;
}
