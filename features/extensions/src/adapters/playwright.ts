import { chromium } from 'playwright-core';

/** The host supplies its existing browser path. This adapter never installs a browser. */
export function launchChromium(options: { executablePath?: string; timeout?: number }) {
  return chromium.launch(options);
}
