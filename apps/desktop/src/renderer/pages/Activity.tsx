import type { ActivityBridge } from '@difm/contracts';
import { Activity as AdminActivity } from '@difm/admin/react';
import { ActionModeAudit } from './action-modes/ActionModeViews.tsx';
import { adminUi } from '../composition/admin-ui.ts';

export function Activity({ activity }: { activity?: ActivityBridge }) {
  return <AdminActivity ui={adminUi} activity={activity} audit={<ActionModeAudit />} />;
}
