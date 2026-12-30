import { revisionBinding } from '@difm/commands';
import { backgroundInput, type BackgroundChange, type BackgroundPreferences } from '@difm/contracts';
import { TaskCommandRefusal } from './shared.ts';

export type SchedulePower = (schedule: { suspend: () => void; resume: () => void }) => () => void;

export function scheduleBackgroundCommand({ read, save, t = (message) => message }: {
  read: () => BackgroundPreferences | undefined;
  save: (input: BackgroundChange) => BackgroundPreferences | undefined;
  t?: (message: string) => string;
}) {
  return {
    id: 'schedule.background',
    approvalCopy: { title: 'Change background settings?', summary: 'Changes whether the app keeps running after the window closes and starts at login.', actionVerb: 'Save changes' },
    input: backgroundInput,
    description: 'Configure whether the desktop app keeps running in the background or starts at login.\nUse when: The user asks to keep Do It For Me running after closing the window (so schedules fire) or to enable/disable launching at OS login.\nDon\'t use when: Reading current background preferences without changing them — use schedule.context instead; creating or pausing a schedule — use schedule.create or schedule.setPaused instead.\nArguments: Required keepRunning (boolean) and startAtLogin (boolean).\nReturns: Updated BackgroundPreferences object (or undefined if unavailable).\nSide effects: Prompts for owner confirmation (external risk) and updates desktop background and login-startup preferences. Does not create or modify any schedules.\nFails when: Throws TaskCommandRefusal with code DESKTOP_REQUIRED when not running in desktop mode, or LOGIN_UNAVAILABLE when startAtLogin is true on an unsupported OS/setup; CommandRefusal with code INPUT on invalid arguments or CHANGED if preferences changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: run in background, start at login, keep app open. Examples: "Keep the app running in the background when I close the window"; "Start Do It For Me automatically when I log in".',
    risk: 'external' as const,
    approvalBinding: revisionBinding('1', 'schedule.background', backgroundInput, ({ startAtLogin }: BackgroundChange) => {
      const current = read();
      if (!current) throw new TaskCommandRefusal('DESKTOP_REQUIRED');
      if (startAtLogin && !current.loginSupported) throw new TaskCommandRefusal('LOGIN_UNAVAILABLE');
      return JSON.stringify(current);
    }),
    approval: ({ keepRunning, startAtLogin }: BackgroundChange) => ({
      title: 'Change background settings?',
      detail: [
        t(keepRunning ? 'Keep running after the window closes' : 'Quit when the window closes'),
        t(startAtLogin ? 'Start Do It For Me at login' : 'Keep automatic startup off'),
      ].join('\n'),
      confirmLabel: 'Save changes',
    }),
    apply: save,
  };
}
