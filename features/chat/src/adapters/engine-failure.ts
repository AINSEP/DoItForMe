import { classifyAgentServiceFailure } from '@jini-ai/agent-runtime';
import { engineFailureAfterStepsCode, engineFailureCode } from '@difm/contracts';
import { isLimitNotice } from '../core/limit-notice.js';
import { failureCopy } from '../core/run-failure-i18n.js';
import { signInNotices } from './chat-run-projection.ts';

/** Shown when the chosen engine is no longer installed. */
export const engineGoneNotice = 'The selected agent is no longer available.';

/** The code for a failed reply that another engine could take over, or nothing for an ordinary failure. */
export function engineFailure({ message, acted }: { message: string; acted?: boolean }) {
  const engine = message === engineGoneNotice || signInNotices.includes(message) ||
    isLimitNotice(message) || message === failureCopy.unavailable || classifyAgentServiceFailure({ text: message }) !== null;
  if (!engine) return undefined;
  return acted ? engineFailureAfterStepsCode : engineFailureCode;
}
