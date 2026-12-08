import type { TrashBridge } from '@difm/contracts';
import { Trash as AdminTrash, TrashSettings as AdminTrashSettings, useTrashData, useTrashActions } from '@difm/admin/react';
import { trashControls } from '../bridge.ts';
import { adminUi } from '../composition/admin-ui.ts';

export function Trash(props: { bridge?: TrashBridge }) {
  return <AdminTrash bridge={trashControls(props.bridge)} ui={adminUi} useData={useTrashData} useActions={useTrashActions} />;
}

export function TrashSettings(props: { bridge?: TrashBridge }) {
  return <AdminTrashSettings bridge={trashControls(props.bridge)} ui={adminUi} useData={useTrashData} />;
}
