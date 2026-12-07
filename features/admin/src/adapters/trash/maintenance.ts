import type { TrashService } from './service.ts';
import type { AdminFailure } from '../../core/index.ts';

export function startTrashPurge({ trash, cleanup, report, historyReady }: {
  trash: TrashService; cleanup: () => Promise<void>; report?: AdminFailure; historyReady: Promise<unknown>;
}) {
  let pending: Promise<void> = historyReady.then(() => undefined, (error) => { report?.({ operation: 'admin.trash.history', error }); });
  const sweep = () => {
    pending = pending.then(async () => {
      const { failed } = trash.purge(trash.due());
      for (const error of failed) report?.({ operation: 'admin.trash.purge_item', error });
      await cleanup();
    }).catch((error: unknown) => { report?.({ operation: 'admin.trash.maintenance', error }); });
  };
  sweep();
  const timer = setInterval(sweep, 86_400_000);
  timer.unref();
  return () => { clearInterval(timer); return pending; };
}
