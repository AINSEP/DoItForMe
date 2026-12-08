import type { ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { ChatApprovalNotice as View } from '@difm/chat/react';
import { Glyph } from '../shared/IconButton.tsx';

export function ChatApprovalNotice(props: Omit<ComponentProps<typeof View>, 'useTranslate' | 'Glyph'>) {
  return <View {...props} useTranslate={useT} Glyph={Glyph} />;
}
