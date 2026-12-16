import type { UpdateCheck } from '@difm/contracts/renderer-command';
import { z } from 'zod';
import { command } from './commands/service.ts';

const releases = 'https://api.github.com/repos/AINSEP/DoItForMe/releases';
const stableRelease = z.object({
  tag_name: z.string(), draft: z.literal(false).optional(), prerelease: z.literal(false).optional(),
});

type ReleaseLookup = { status: Exclude<UpdateCheck['status'], 'available'>; latest: number[] | null };

function stableVersion(value: string) {
  if (!/^v?(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/u.test(value)) return null;
  const parts = value.replace(/^v/u, '').split('.').map(Number);
  return parts.every(Number.isSafeInteger) ? parts : null;
}

function limited(response: Response) {
  return response.status === 429 || (response.status === 403 &&
    (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')));
}

function isNewer(latest: number[], current: number[]) {
  const difference = latest.findIndex((part, index) => part !== current[index]);
  return difference >= 0 && latest[difference]! > current[difference]!;
}

/** A 404 also means the repository isn't publicly visible, so only an empty release list proves nothing was published. */
async function releaseList(fetch: typeof globalThis.fetch, options: RequestInit): Promise<ReleaseLookup> {
  const list = await fetch(releases, options);
  if (limited(list)) return { status: 'limited', latest: null };
  if (!list.ok) return { status: 'unavailable', latest: null };
  const entries: unknown = await list.json();
  const unpublished = Array.isArray(entries) && entries.length === 0;
  return { status: unpublished ? 'unpublished' : 'unavailable', latest: null };
}

/** Reads the latest stable release, or reports why none could be read. */
async function latestRelease(fetch: typeof globalThis.fetch, options: RequestInit): Promise<ReleaseLookup> {
  const response = await fetch(releases + '/latest', options);
  if (limited(response)) return { status: 'limited', latest: null };
  if (response.status === 404) return releaseList(fetch, options);
  if (!response.ok) return { status: 'unavailable', latest: null };
  const release = stableRelease.safeParse(await response.json());
  const latest = release.success ? stableVersion(release.data.tag_name) : null;
  return latest ? { status: 'current', latest } : { status: 'unavailable', latest: null };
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
        const release = await latestRelease(fetch, options);
        if (!release.latest) return result(release.status);
        const latest = release.latest.join('.');
        return result(isNewer(release.latest, current) ? 'available' : 'current', latest);
      } catch {
        return result('unavailable');
      }
    },
  });
}
