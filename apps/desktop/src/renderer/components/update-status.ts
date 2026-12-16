import type { UpdateCheck } from '@difm/contracts/renderer-command';
import type { useT } from '@jini-ai/ui';

type Translate = ReturnType<typeof useT>;

/** One line under the update button: the release status, or why the check could not finish. */
export function updateStatusText(t: Translate, result: UpdateCheck | undefined, failed: boolean) {
  if (failed || result?.status === 'unavailable') return t('Could not reach the release page. Try again later.');
  if (result?.status === 'current') return t('Version {version} is up to date.', { version: result.installed });
  if (result?.status === 'unpublished') return t('No releases have been published yet.');
  if (result?.status === 'limited') return t('GitHub is limiting requests. Try again later.');
  return null;
}
