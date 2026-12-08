export type BrowserControl = 'ainsep' | 'claude-in-chrome' | 'codex-browser' | 'none';

export function resolveBrowserControl({ ainsepConnected, engine, claudeInChromeAvailable, codexBrowserAvailable }: {
  ainsepConnected: boolean;
  engine: string;
  claudeInChromeAvailable: boolean;
  codexBrowserAvailable: boolean;
}): BrowserControl {
  if (ainsepConnected) return 'ainsep';
  if (engine === 'claude' && claudeInChromeAvailable) return 'claude-in-chrome';
  if (engine === 'codex' && codexBrowserAvailable) return 'codex-browser';
  return 'none';
}

export const claudeInChromeTools = 'mcp__claude-in-chrome__*';

export function claudeChromeRunOptions(control: BrowserControl) {
  const chromeIntegration = control === 'claude-in-chrome';
  return { chromeIntegration, browserDenies: chromeIntegration ? [] : [claudeInChromeTools] };
}
