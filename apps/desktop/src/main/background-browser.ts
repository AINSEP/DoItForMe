import { defaultBrowserAccess, type BrowserAccess, type BrowserOperation } from '@difm/contracts';
import type { DesktopRunScope } from './desktop-run-scope.ts';

export function backgroundBrowserAccess(scope: DesktopRunScope | null): BrowserAccess | undefined {
  if (!scope || scope.skillLearning || scope.ocrVision) return;
  // A message or a call may look things up. It cannot click or type, so it cannot buy, delete or send.
  if (scope.channelMessage || scope.phone) return 'read-only';
  if (scope.task || scope.scheduled) return scope.browserAccess ?? defaultBrowserAccess;
}

const safePlaywrightReads = new Set<BrowserOperation>(['snapshot', 'navigate']);

export function permitsBackgroundTab(access: BrowserAccess | undefined, operation: BrowserOperation) {
  return access === undefined || access === 'full' || (access === 'read-only' && safePlaywrightReads.has(operation));
}
