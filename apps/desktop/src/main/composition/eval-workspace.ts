import type { DatabaseSync } from 'node:sqlite';
import type { ChatAgUi } from '../chat-ipc.ts';
import { userCall, type DesktopCommands } from '../commands/service.ts';

export type EvalWorkspace = {
  quiesce: () => Promise<void>;
  leftovers: () => string[];
  resume: () => void;
};

const liveGoals = "SELECT id FROM task_goals WHERE state IN ('active','checking','continuing','blocked')";
const backgroundWork = [
  ['task attempts', "SELECT id FROM task_attempts WHERE state = 'running'"],
  ['schedule runs', "SELECT id FROM scheduler_runs WHERE status = 'running'"],
] as const;

// Only the pause and cleanup controls the eval reset needs, so this file stays free of the scheduler and outbox wiring.
type EvalSchedules = {
  suspend: () => void;
  resume: () => void;
  proposals: { list: () => readonly { id: string }[]; dismiss: (input: { id: string }) => unknown };
};
type EvalNotifications = { pause: () => Promise<void>; resume: () => void };

export function bindEvalWorkspace({ chat, commands, db, chatDb, schedules, notifications }: {
  chat: ChatAgUi; commands: DesktopCommands; db: DatabaseSync; chatDb: DatabaseSync; schedules: EvalSchedules; notifications: EvalNotifications;
}): EvalWorkspace {
  const activeWork = () => [
    ...backgroundWork.flatMap(([label, sql]) => db.prepare(sql).all().map(({ id }) => `${label}: ${id}`)),
    ...chatDb.prepare("SELECT id FROM phone_runs WHERE status = 'running'").all().map(({ id }) => `phone run: ${id}`),
  ];
  return {
    async quiesce() {
      schedules.suspend();
      await notifications.pause();
      commands.close();
      for (const { id } of schedules.proposals.list()) schedules.proposals.dismiss({ id });
      for (const { id } of db.prepare(liveGoals).all()) await commands.registry.invoke('goal.cancel', { goalId: id }, userCall());
      await chat.resetSession();
      const active = activeWork();
      if (active.length) throw new Error('Background work still active: ' + active.join(', '));
    },
    resume() { schedules.resume(); notifications.resume(); },
    leftovers: () => [
      ...schedules.proposals.list().map(({ id }) => `schedule proposal: ${id}`),
      ...activeWork(),
      ...commands.state().approvals.map(({ id }) => `command approval: ${id}`),
      ...(chat.pendingApproval() ? ['pending chat approval'] : []),
    ],
  };
}
