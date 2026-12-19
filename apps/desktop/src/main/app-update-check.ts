import type { UpdateCheck } from '@difm/contracts/renderer-command';
import { z } from 'zod';
import { command } from './commands/service.ts';

const releases = 'https://api.github.com/repos/AINSEP/DoItForMe/releases';
const stableRelease = z.object({
  tag_name: z.string(), draft: z.literal(false).optional(), prerelease: z.literal(false).optional(),
});

function stableVersion(value: string) {
  if (!/^v?(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/u.test(value)) return null;
  const parts = value.replace(/^v/u, '').split('.').map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function limited(response: Response) {
  return response.status === 429 || (response.status === 403 &&
    (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')));
}

export function updateCheckCommand({ fetch, appVersion: installed }: { fetch: typeof globalThis.fetch; appVersion: string }) {
  return command({
    id: 'app.checkUpdates', risk: 'read', description: 'Compare the installed Do It For Me version with the latest public stable GitHub release.',
    input: z.strictObject({}),
    output: z.strictObject({
      status: z.enum(['available', 'current', 'unpublished', 'unavailable', 'limited']),
      installed: z.string(), latest: z.string().nullable(),
    }),
    apply: async (_, caller): Promise<UpdateCheck> => {
      const result = (status: UpdateCheck['status'], latest: string | null = null) => ({ status, installed, latest });
      const current = stableVersion(installed);
      if (!current) return result('unavailable');
      const timeout = AbortSignal.timeout(8_000);
      const options: RequestInit = {
        method: 'GET', redirect: 'error', credentials: 'omit',
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DoItForMe-UpdateCheck' },
        signal: caller.signal ? AbortSignal.any([caller.signal, timeout]) : timeout,
      };
      try {
        const response = await fetch(releases + '/latest', options);
        if (limited(response)) return result('limited');
        if (response.status === 404) {
          // GitHub also returns 404 for repositories that aren't publicly visible.
          const list = await fetch(releases, options);
          if (limited(list)) return result('limited');
          if (!list.ok) return result('unavailable');
          const entries: unknown = await list.json();
          return result(Array.isArray(entries) && entries.length === 0 ? 'unpublished' : 'unavailable');
        }
        if (!response.ok) return result('unavailable');
        const release = stableRelease.safeParse(await response.json());
        const latest = release.success && stableVersion(release.data.tag_name);
        if (!latest) return result('unavailable');
        const difference = latest.findIndex((part, index) => part !== current[index]);
        const newer = difference >= 0 && latest[difference]! > current[difference]!;
        return result(newer ? 'available' : 'current', latest.join('.'));
      } catch {
        return result('unavailable');
      }
    },
  });
}
