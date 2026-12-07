import type { ComponentProps } from 'react';
import type { DifmBridge } from '../../../contracts/bridge.ts';
import { setupControls } from '../../bridge.ts';
import { SetupWizard as AdminSetup } from '@difm/admin/react';
import { adminUi } from '../../composition/admin-ui.ts';

export { useSetupWizard } from '@difm/admin/react';
export function SetupWizard(props: Omit<ComponentProps<typeof AdminSetup>, 'ui' | 'ports'> & { ports: Pick<DifmBridge, 'plugins' | 'apiKeys'> & { setup: NonNullable<DifmBridge['setup']>; openLink: DifmBridge['chat']['openPublicLink'] } }) {
  return <AdminSetup {...props} ui={adminUi} ports={setupControls(props.ports)} />;
}
