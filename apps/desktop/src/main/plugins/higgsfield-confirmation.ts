import { bindMcpConfirmation } from './confirmation.ts';

export function bindHiggsfieldConfirmation(ports: Omit<Parameters<typeof bindMcpConfirmation>[0], 'presentation'>) {
  return bindMcpConfirmation({ ...ports, presentation: () => ({
    title: 'Confirm Higgsfield request', message: 'This Higgsfield request may use workspace credits.',
  }) });
}
