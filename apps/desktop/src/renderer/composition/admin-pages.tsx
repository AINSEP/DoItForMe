import type { ComponentProps } from 'react';
import type { ActivityBridge, TrashBridge } from '@difm/contracts';
import type { DifmBridge } from '../../contracts/bridge.ts';
import {
  Activity as AdminActivity, Trash as AdminTrash, TrashSettings as AdminTrashSettings, SetupWizard as AdminSetup,
  useTrashData, useTrashActions,
} from '@difm/admin/react';
import { setupControls, trashControls } from '../bridge.ts';
import { ActionModeAudit } from '../pages/action-modes/ActionModeViews.tsx';
import { adminUi } from './admin-ui.ts';

export { useSetupWizard } from '@difm/admin/react';

export function Activity({ activity }: { activity?: ActivityBridge }) {
  return <AdminActivity ui={adminUi} activity={activity} audit={<ActionModeAudit />} />;
}

export function Trash({ bridge }: { bridge?: TrashBridge }) {
  return <AdminTrash bridge={trashControls(bridge)} ui={adminUi} useData={useTrashData} useActions={useTrashActions} />;
}

export function TrashSettings({ bridge }: { bridge?: TrashBridge }) {
  return <AdminTrashSettings bridge={trashControls(bridge)} ui={adminUi} useData={useTrashData} />;
}

type SetupBridge = Pick<DifmBridge, 'plugins' | 'apiKeys'> & {
  setup: NonNullable<DifmBridge['setup']>;
  openLink: DifmBridge['chat']['openPublicLink'];
};

export function SetupWizard(props: Omit<ComponentProps<typeof AdminSetup>, 'ui' | 'ports'> & { ports: SetupBridge }) {
  return <AdminSetup {...props} ui={adminUi} ports={setupControls(props.ports)} />;
}
