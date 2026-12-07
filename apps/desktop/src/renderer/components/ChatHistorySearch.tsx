import type { ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { SearchResults as View } from '@difm/chat/react';

export { focusMessage, useSearch } from '@difm/chat/react';

export function SearchResults(props: Omit<ComponentProps<typeof View>, 'useTranslate'>) {
  return <View {...props} useTranslate={useT} />;
}
