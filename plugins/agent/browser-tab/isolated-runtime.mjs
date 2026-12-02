import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const uvVersion = '0.9.28';
const releases = {
  'darwin-arm64': ['aarch64-apple-darwin', '12163fe09eb292d3ad1ea0f132a84485c902e2ff360d57562bf676e6615fcba0'],
  'darwin-x64': ['x86_64-apple-darwin', '3a8030881d13b824e5168f5e4d060e715e40753249766bda3d52d6771d93b169'],
  'linux-arm64': ['aarch64-unknown-linux-gnu', '382c342735ff29f8ba4574d88e39bca798bcbac50bff6742710ca9cd8143e7d2'],
  'linux-x64': ['x86_64-unknown-linux-gnu', '66ad1822dd9cf96694b95c24f25bc05cff417a65351464da01682a91796d1f2b'],
  'win32-arm64': ['aarch64-pc-windows-msvc', '081703fa19ae05a49f486f97468f7792e1cdacda403a091b151af7f5bd6f4595'],
  'win32-x64': ['x86_64-pc-windows-msvc', '9cb567fcd92f31431220ce620787043b946c30b9bb46ca213780e5ef471453be'],
};

export const supported = Object.hasOwn(releases, `${process.platform}-${process.arch}`);
const windows = process.platform === 'win32';
export const python = (root) => path.join(root, 'venv', windows ? 'Scripts/python.exe' : 'bin/python');
export const isolatedEnv = (root) => ({
  PLAYWRIGHT_BROWSERS_PATH: path.join(root, 'chromium'),
  BROWSER_USE_CONFIG_DIR: path.join(root, 'config'),
  BROWSER_USE_DISABLE_TELEMETRY: 'true',
  ANONYMIZED_TELEMETRY: 'false',
  PYTHONDONTWRITEBYTECODE: '1', PYTHON_DOTENV_DISABLED: '1',
});

export async function install({ root, download, exec }) {
  const [target, checksum] = releases[`${process.platform}-${process.arch}`];
  const archive = `uv-${target}.${windows ? 'zip' : 'tar.gz'}`;
  const file = await download(`https://github.com/astral-sh/uv/releases/download/${uvVersion}/${archive}`, checksum);
  const bin = path.join(root, 'bin');
  await mkdir(bin);
  await exec('tar', ['-xf', file, '-C', bin, ...(!windows ? ['--strip-components=1'] : [])]);
  const uv = path.join(bin, windows ? 'uv.exe' : 'uv');
  const env = { ...isolatedEnv(root), UV_PYTHON_INSTALL_DIR: path.join(root, 'python'), UV_CACHE_DIR: path.join(root, 'cache'),
    UV_NO_CONFIG: '1', UV_NO_CACHE: '1', UV_KEYRING_PROVIDER: 'disabled', UV_PYTHON_PREFERENCE: 'only-managed' };
  await exec(uv, ['venv', '--python', '3.12.12', path.join(root, 'venv')], env);
  await exec(uv, ['pip', 'install', '--python', python(root), '--index-url', 'https://pypi.org/simple', 'browser-use==0.11.13', 'pydantic-settings==2.13.1', 'playwright==1.58.0'], env);
  await exec(python(root), ['-m', 'playwright', 'install', 'chromium', '--no-shell'], env);
}
