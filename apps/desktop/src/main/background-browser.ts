import { defaultBrowserAccess, type BrowserAccess, type BrowserOperation } from '@difm/contracts';
import type { DesktopRunScope } from './desktop-agent-turn-policy.ts';

export function backgroundBrowserAccess(scope: DesktopRunScope | null): BrowserAccess | undefined {
  if (!scope || scope.channelMessage || scope.skillLearning || scope.ocrVision || scope.phone) return;
  if (scope.task || scope.scheduled) return scope.browserAccess ?? defaultBrowserAccess;
}

const safePlaywrightReads = new Set<BrowserOperation>(['snapshot', 'navigate', 'extract_table', 'screenshot', 'wait_for']);

export function permitsBackgroundTab(access: BrowserAccess | undefined, operation: BrowserOperation) {
  return access === undefined || access === 'full' || (access === 'read-only' && safePlaywrightReads.has(operation));
}
