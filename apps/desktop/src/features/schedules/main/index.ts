import { backgroundInput, type BackgroundChange, type BackgroundPreferences } from '../contracts/index.ts';

export type SchedulePower = (schedule: { suspend: () => void; resume: () => void }) => () => void;

export function scheduleBackgroundCommand({ read, save, t = (message) => message }: {
  read: () => BackgroundPreferences | undefined;
  save: (input: BackgroundChange) => BackgroundPreferences | undefined;
  t?: (message: string) => string;
}) {
  return {
    id: 'schedule.background',
    input: backgroundInput,
    description: 'Choose whether DIFM stays open in the background or starts at login.',
    risk: 'external' as const,
    revision: ({ startAtLogin }: BackgroundChange) => {
      const current = read();
      if (!current) throw new Error('Background preferences are available in the desktop app.');
      if (startAtLogin && !current.loginSupported) throw new Error('Start at login is available for installed desktop builds using the default profile.');
      return JSON.stringify(current);
    },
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
