export type BrowserControl = 'ainsep' | 'claude-in-chrome' | 'codex-browser' | 'playwright' | 'none';

export function resolveBrowserControl({ ainsepConnected, engine, claudeInChromeAvailable, codexBrowserAvailable, playwrightAvailable }: {
  ainsepConnected: boolean;
  engine: string;
  claudeInChromeAvailable: boolean;
  codexBrowserAvailable: boolean;
  playwrightAvailable: boolean;
}): BrowserControl {
  if (ainsepConnected) return 'ainsep';
  if (engine === 'claude' && claudeInChromeAvailable) return 'claude-in-chrome';
  if (engine === 'codex' && codexBrowserAvailable) return 'codex-browser';
  if (playwrightAvailable) return 'playwright';
  return 'none';
}

export function usesDifmTabTools(control?: BrowserControl) {
  return control === 'codex-browser' || control === 'playwright';
}

export const claudeInChromeTools = 'mcp__claude-in-chrome__*';

export function claudeChromeRunOptions(control: BrowserControl) {
  const chromeIntegration = control === 'claude-in-chrome';
  return { chromeIntegration, browserDenies: chromeIntegration ? [] : [claudeInChromeTools] };
}
