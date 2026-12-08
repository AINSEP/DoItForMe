import { lazy, type ReactNode } from 'react';
import type { OfficeDocumentsSlot } from '@difm/contracts';
import { officeDocumentEditor } from '@difm/documents/react';
import type { ViewsBridge } from '../../contracts/views.ts';

const EmbeddedEditor = lazy(() => import('../views/EmbeddedEditor.tsx'));
export function officeDocumentsSlot(bridge: ViewsBridge): OfficeDocumentsSlot<ReactNode> {
  return officeDocumentEditor(({ key, id, title, extra }) =>
    <EmbeddedEditor key={key} id={id} title={title} bridge={bridge} fullScreen readOnly={false} extra={extra} />);
}
