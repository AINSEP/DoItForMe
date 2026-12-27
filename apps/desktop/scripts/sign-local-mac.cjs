const { execFileSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { join } = require('node:path');

function isSigningAllowed() {
  const requireFromBuilder = createRequire(require.resolve('electron-builder/package.json'));
  const { isSignAllowed } = requireFromBuilder('app-builder-lib/out/codeSign/macCodeSign.js');
  return isSignAllowed(false);
}

// In electron-builder 26.18.0, MacPackager.signApp returns true even when
// sign() skips a missing identity, so afterSign runs before artifact creation.
module.exports = function signLocalMac(context, {
  platform = process.platform,
  env = process.env,
  run = execFileSync,
  canSign = isSigningAllowed,
} = {}) {
  if (platform !== 'darwin' || context.electronPlatformName !== 'darwin' || env.CI) return;

  const { appOutDir, packager } = context;
  const options = packager.platformSpecificBuildOptions;
  if (options.identity !== undefined || options.sign || packager.forceCodeSigning ||
      packager.getCscLink() || env.CSC_NAME || env.CSC_KEYCHAIN || !canSign()) return;

  const app = join(appOutDir, `${packager.appInfo.productFilename}.app`);
  try {
    run('/usr/bin/codesign', ['--display', app], { encoding: 'utf8' });
    return;
  } catch (error) {
    if (error.status !== 1 || !error.stderr?.trimEnd().endsWith(': code object is not signed at all')) throw error;
  }

  run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
