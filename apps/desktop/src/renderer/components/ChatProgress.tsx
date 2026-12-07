import type { ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { ChatProgressLine as View } from '@difm/chat/react';

export function ChatProgressLine(props: Omit<ComponentProps<typeof View>, 'useTranslate'>) {
  return <View {...props} useTranslate={useT} />;
}
