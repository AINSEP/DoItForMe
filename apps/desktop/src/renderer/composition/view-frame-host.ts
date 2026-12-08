import { widgetFramePath, widgetFrameScheme } from '@difm/contracts';
import { followFrameLink } from '../external-link.ts';
import { hasBrowserBridge } from '../web/browser-bridge.ts';

export const frames = {
  url: (token: string) => hasBrowserBridge(window) ? widgetFramePath + token : widgetFrameScheme + '://frame/' + token,
  followLink: followFrameLink,
  reportRelease: (error: unknown) => { console.warn('Could not release the view frame.', error instanceof Error ? error.name : typeof error); },
};
