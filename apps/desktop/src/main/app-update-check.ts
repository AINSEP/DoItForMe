import { createUpdateCheckNow, type CheckableUpdater } from '@jini-ai/desktop-host/electron/updates';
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

function newer(latest: number[], current: number[]) {
  const difference = latest.findIndex((part, index) => part !== current[index]);
  return difference >= 0 && latest[difference]! > current[difference]!;
}

/** Why a check found no release to compare with. */
class Unanswered extends Error {
  readonly status: 'unpublished' | 'unavailable' | 'limited';
  constructor(status: Unanswered['status']) {
    super(status);
    this.status = status;
  }
}

function refuseLimit(response: Response) {
  if (response.status === 429 || (response.status === 403 &&
    (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')))) {
    throw new Unanswered('limited');
  }
  return response;
}

async function latestRelease(fetch: typeof globalThis.fetch, signal: AbortSignal) {
  const options: RequestInit = {
    method: 'GET', redirect: 'error', credentials: 'omit', signal,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'DoItForMe-UpdateCheck' },
  };
  const response = refuseLimit(await fetch(releases + '/latest', options));
  if (response.status === 404) {
    // GitHub also answers 404 for a repository that isn't publicly visible.
    const list = refuseLimit(await fetch(releases, options));
    const entries: unknown = list.ok ? await list.json() : null;
    throw new Unanswered(Array.isArray(entries) && !entries.length ? 'unpublished' : 'unavailable');
  }
  const release = response.ok ? stableRelease.safeParse(await response.json()) : undefined;
  const version = release?.success ? stableVersion(release.data.tag_name) : null;
  if (!version) throw new Unanswered('unavailable');
  return version;
}

/** Jini's manual check over the public release list. It only looks: nothing is downloaded or installed. */
async function checkReleases({ fetch, installed, signal }: { fetch: typeof globalThis.fetch; installed: string; signal: AbortSignal }): Promise<UpdateCheck> {
  const current = stableVersion(installed);
  let latest: string | null = null;
  let unanswered: UpdateCheck['status'] = 'unavailable';
  const updater: CheckableUpdater = {
    autoDownload: false, autoInstallOnAppQuit: false,
    checkForUpdates: async () => {
      try {
        const found = await latestRelease(fetch, signal);
        latest = found.join('.');
        return { isUpdateAvailable: newer(found, current!), updateInfo: { version: latest } };
      } catch (error) {
        if (error instanceof Unanswered) unanswered = error.status;
        throw error;
      }
    },
  };
  const outcome = await createUpdateCheckNow({
    isPackaged: false, currentVersion: () => installed, skipReason: () => current ? null : 'unreadable version',
    automaticUpdates: () => false, readyVersion: () => null, loadUpdater: async () => updater,
    showReadyPrompt: async () => {}, notify: () => {}, log: () => {},
    copy: { notice: () => null, downloadFailed: () => ({ type: 'error', message: '', detail: '' }), checkFailedDetails: () => '' },
    describeErrorForLog: () => 'release check failed', describeErrorMessage: () => 'release check failed',
  }).checkNow();
  if (outcome.kind === 'available') return { status: 'available', installed, latest };
  if (outcome.kind === 'up-to-date') return { status: 'current', installed, latest };
  return { status: unanswered, installed, latest: null };
}

export function updateCheckCommand({ fetch, appVersion, allowReleaseCheck }: { allowReleaseCheck: boolean; fetch: typeof globalThis.fetch; appVersion: string }) {
  return command({
    id: 'app.checkUpdates', risk: 'read',
    description: 'Check whether a newer public release of Do It For Me exists than the installed version.\nUse when: the owner asks if the app is up to date, which version is installed, or whether there is an update.\nDon\'t use when: checking memory or errors — use diagnostics.memory.get or diagnostics.errors.list instead.\nArguments: None (empty object {}).\nReturns: { status: "available" | "current" | "unpublished" (no releases yet) | "limited" (GitHub rate limit) | "unavailable" (could not check), installed, latest (version string or null) }. The release page is https://github.com/AINSEP/DoItForMe/releases/latest.\nSide effects: read-only requests in release builds to GitHub; never downloads or installs anything.\nFails when: unknown arguments are passed (INPUT).\nKeywords: check for updates, new version, latest release, app version. Example requests: "Is there an update for Do It For Me?"; "Am I on the latest version?".',
    input: z.strictObject({}),
    output: z.object({
      status: z.enum(['available', 'current', 'unpublished', 'unavailable', 'limited']),
      installed: z.string(), latest: z.string().nullable(),
    }),
    apply: (_input, caller) => {
      if (!allowReleaseCheck) return Promise.resolve<UpdateCheck>({ status: 'unavailable', installed: appVersion, latest: null });
      const timeout = AbortSignal.timeout(8_000);
      return checkReleases({ fetch, installed: appVersion, signal: caller.signal ? AbortSignal.any([caller.signal, timeout]) : timeout });
    },
  });
}
