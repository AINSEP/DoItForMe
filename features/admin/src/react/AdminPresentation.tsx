import type { ComponentProps, ComponentType, ReactNode } from 'react';
import { I18nProvider as RendererI18nProvider } from '@jini-ai/ui/renderers';

/** The host supplies the localized catalog and the AdminKit capabilities for its screens. */
export function AdminPresentation({ children, dictionary, Kit }: {
  children: ReactNode;
  dictionary: ComponentProps<typeof RendererI18nProvider>['dictionary'];
  Kit: ComponentType<{ children: ReactNode }>;
}) {
  return <RendererI18nProvider dictionary={dictionary}><Kit>{children}</Kit></RendererI18nProvider>;
}
