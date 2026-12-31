/**
 * @file Camera and microphone access. Our own page may record audio; no other frame may (widgets, embedded
 * sites), and nothing may open the camera. Electron grants every request when no handler is set, so this
 * narrows `media` only and leaves the other permissions as they were.
 */
import type { Session } from 'electron';

type Frame = { requestingUrl?: string | undefined; isMainFrame: boolean };

export function restrictMediaPermission(
  session: Pick<Session, 'setPermissionRequestHandler' | 'setPermissionCheckHandler'>,
  isTrustedFrame: (input: { frameUrl: string }) => boolean,
): void {
  const ours = ({ requestingUrl, isMainFrame }: Frame) => isMainFrame && isTrustedFrame({ frameUrl: requestingUrl ?? '' });
  session.setPermissionRequestHandler((_contents, permission, done, details) => {
    if (permission !== 'media') return done(true);
    const types = 'mediaTypes' in details ? details.mediaTypes : undefined;
    done(ours(details) && types?.length === 1 && types[0] === 'audio');
  });
  session.setPermissionCheckHandler((_contents, permission, _origin, details) =>
    permission !== 'media' || (details.mediaType !== 'video' && ours(details)));
}
