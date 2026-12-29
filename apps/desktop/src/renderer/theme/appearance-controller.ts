/** The window's theme controller, for the settings page. Unset where the app does not start theming. */
import type { BrowserAppearance } from '@jini-ai/theming/browser';

let current: BrowserAppearance | undefined;

export const appearanceController = () => current;

export function setAppearanceController(controller: BrowserAppearance | undefined) {
  current = controller;
}
