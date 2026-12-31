import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installMicrophonePermissions } from '@jini-ai/desktop-host/electron';

type Request = (contents: null, permission: string, done: (granted: boolean) => void, details: object) => void;
type Check = (contents: null, permission: string, origin: string, details: object) => boolean;

test('only our own main frame may use the microphone, and nothing may use the camera', () => {
  let request: Request | undefined;
  let check: Check | undefined;
  installMicrophonePermissions({ session: {
    setPermissionRequestHandler: (handler) => { request = handler as unknown as Request; },
    setPermissionCheckHandler: (handler) => { check = handler as unknown as Check; },
  }, isTrustedFrame: ({ frameUrl }) => frameUrl === 'app:own' });
  const asks = (permission: string, details: object) => {
    let granted: boolean | undefined;
    request?.(null, permission, (value) => { granted = value; }, details);
    return granted;
  };
  const own = { requestingUrl: 'app:own', isMainFrame: true };
  const audio = { ...own, mediaTypes: ['audio'] };

  assert.equal(asks('media', audio), true);
  assert.equal(asks('media', { ...own, mediaTypes: ['video'] }), false);
  assert.equal(asks('media', { ...own, mediaTypes: ['audio', 'video'] }), false);
  assert.equal(asks('media', own), false);
  assert.equal(asks('media', { ...audio, isMainFrame: false }), false);
  assert.equal(asks('media', { ...audio, requestingUrl: 'app:other' }), false);
  assert.equal(asks('notifications', { isMainFrame: false }), true);

  const checks = (permission: string, details: object) => check?.(null, permission, '', details);
  assert.equal(checks('media', { ...own, mediaType: 'audio' }), true);
  assert.equal(checks('media', { ...own, mediaType: 'video' }), false);
  assert.equal(checks('media', { ...own, mediaType: 'audio', isMainFrame: false }), false);
  assert.equal(checks('media', { isMainFrame: true, mediaType: 'audio' }), false);
  assert.equal(checks('clipboard-sanitized-write', { isMainFrame: false }), true);
});
