import { optionalMediaFailure } from './optional-media.js';
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const formats = new Map([
  ['video/mp4', 'mov'], ['video/quicktime', 'mov'], ['video/x-m4v', 'mov'],
  ['video/webm', 'matroska'], ['video/x-matroska', 'matroska'],
]);

async function findExecutable({ name, env, platform }: { name: string; env: NodeJS.ProcessEnv; platform: NodeJS.Platform }) {
  const paths = (env.PATH ?? env.Path ?? '').split(path.delimiter).filter((directory) => path.isAbsolute(directory));
  if (platform === 'darwin') paths.push('/opt/homebrew/bin', '/usr/local/bin', '/usr/bin');
  for (const directory of paths) {
    const file = path.join(directory, platform === 'win32' ? `${name}.exe` : name);
    if (await isExecutable(file)) return file;
  }
  return undefined;
}

async function isExecutable(file: string) {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch (error) {
    // The next absolute PATH entry may have the codec.
    if (error instanceof Error) return false;
    throw error;
  }
}

type VideoInput = { command: string; input: string[]; signal: AbortSignal };

async function duration({ command, input, signal }: VideoInput) {
  const { stdout } = await exec(command, ['-v', 'error', ...input,
    '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1'],
  { maxBuffer: 64 * 1024, timeout: 6_000, windowsHide: true, signal });
  const seconds = Number(stdout.trim());
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

async function poster({ command, input, signal }: VideoInput) {
  const { stdout } = await exec(command, ['-v', 'error', '-nostdin', '-threads', '1', ...input,
    '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=480:360:force_original_aspect_ratio=decrease',
    '-filter_threads', '1', '-threads', '1', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'],
  { encoding: 'buffer', maxBuffer: 512 * 1024, timeout: 8_000, windowsHide: true, signal });
  return stdout.length ? stdout : undefined;
}

export function createVideoPreview({ env, platform }: { env: NodeJS.ProcessEnv; platform: NodeJS.Platform }) {
  const locate = ({ name }: { name: string }) => findExecutable({ name, env, platform });
  return async ({ mime, filePath, signal }: { mime: string; filePath: string; signal: AbortSignal }) => {
    const format = formats.get(mime);
    if (!format || signal.aborted) return {};
    const input = ['-protocol_whitelist', 'file', '-format_whitelist', format, '-max_alloc', '67108864', '-f', format];
    if (format === 'mov') input.push('-enable_drefs', '0', '-use_absolute_path', '0');
    input.push('-i', filePath);
    const ffprobe = await locate({ name: 'ffprobe' });
    const ffmpeg = await locate({ name: 'ffmpeg' });
    const seconds = ffprobe ? await duration({ command: ffprobe, input, signal }).catch(optionalMediaFailure) : undefined;
    const thumbnail = ffmpeg ? await poster({ command: ffmpeg, input, signal }).catch(optionalMediaFailure) : undefined;
    return { seconds, thumbnail };
  };
}
