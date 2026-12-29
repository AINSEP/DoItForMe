const assert = require('node:assert/strict');
const { join } = require('node:path');
const { test } = require('node:test');
const signLocalMac = require('./sign-local-mac.cjs');

test('ad-hoc signs only unsigned local Mac bundles after builder signing', () => {
  const context = {
    appOutDir: 'package output',
    electronPlatformName: 'darwin',
    packager: {
      platformSpecificBuildOptions: {},
      appInfo: { productFilename: 'Do It For Me' },
      getCscLink: () => undefined,
    },
  };
  const app = join(context.appOutDir, 'Do It For Me.app');
  const commands = [];
  let displayError;
  const options = {
    platform: 'darwin',
    env: { CSC_IDENTITY_AUTO_DISCOVERY: 'false' },
    canSign: () => true,
    run(command, args) {
      assert.equal(command, '/usr/bin/codesign');
      commands.push(args);
      if (args[0] === '--display' && displayError) throw displayError;
    },
  };

  signLocalMac(context, options);
  assert.deepEqual(commands.splice(0), [['--display', app]]);

  displayError = { status: 1, stderr: `${app}: code object is not signed at all\n` };
  signLocalMac(context, options);
  assert.deepEqual(commands.splice(0), [
    ['--display', app],
    ['--force', '--deep', '--sign', '-', app],
  ]);

  signLocalMac(context, { ...options, platform: 'linux' });
  signLocalMac(context, { ...options, env: { CSC_NAME: 'Release certificate' } });
  signLocalMac(context, { ...options, canSign: () => false });
  context.packager.platformSpecificBuildOptions.identity = null;
  signLocalMac(context, options);
  assert.deepEqual(commands, []);
});
