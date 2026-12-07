import { lazy, type ReactNode } from 'react';
import type { OfficeDocumentsSlot } from '@difm/contracts';
import type { ViewsBridge } from '../../contracts/views.ts';

// Documents can replace this contribution without the Office feature importing an editor.
const EmbeddedEditor = lazy(() => import('../views/EmbeddedEditor.tsx'));
export function officeDocumentsSlot(bridge: ViewsBridge): OfficeDocumentsSlot<ReactNode> {
  return ({ item, extra }) => <EmbeddedEditor key={item.id} id={item.id} title={item.title} bridge={bridge} fullScreen readOnly={false} extra={extra} />;
}
