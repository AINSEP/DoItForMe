import { mayGrantComputerApp as mayGrant, type ComputerProviderApp } from '@jini-ai/computer-use';

/** Handed to Jini's grant check. It names this app, so the assistant can never be granted control of its own host. */
export const computerRestrictedApps: readonly RegExp[] = [/do[\W_]*it[\W_]*for[\W_]*me/iu];

export const mayGrantComputerApp = (app: ComputerProviderApp) => mayGrant(app, computerRestrictedApps);
export { requiresComputerHandoff, targetElement } from '@jini-ai/computer-use';
