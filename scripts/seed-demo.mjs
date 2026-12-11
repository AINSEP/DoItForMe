#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { resolveElectronUserDataDir } from '@jini-ai/platform/fs';
import { claimProfile } from '../apps/desktop/src/main/profile-lease.ts';

const repo = path.resolve(import.meta.dirname, '..');
const profileFile = 'lantern-kelp-demo.json';
const spanish = /^es(?:[-_.]|$)/iu.test(process.env.LC_ALL || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale);
const tr = (english, es) => spanish ? es : english;
const use = 'pnpm run seed:demo --user-data <dir> [--force]';

function canonical(input) {
  let current = path.resolve(input);
  const missing = [];
  for (;;) {
    try { lstatSync(current); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.unshift(path.basename(current));
      current = path.dirname(current);
      continue;
    }
    // Resolve links only after lstat, so dangling links fail closed.
    return path.join(realpathSync(current), ...missing);
  }
}

function sameOrInside(dir, protectedDir) {
  const normalize = process.platform === 'linux' ? (value) => value : (value) => value.toLowerCase();
  const relative = path.relative(normalize(protectedDir), normalize(dir));
  return !relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

function checkTarget(input) {
  const target = canonical(input);
  const required = { homeDir: homedir(), env: process.env, platform: process.platform };
  const names = ['Do It For Me', 'DoItForMe', 'difm-desktop', 'Electron'];
  const blocked = [...names.map((appName) => resolveElectronUserDataDir({ ...required, appName })), process.env.DIFM_USER_DATA_DIR?.trim()];
  for (const candidate of blocked.filter(Boolean)) {
    if ([path.resolve(candidate), canonical(candidate)].some((dir) => sameOrInside(target, dir) || sameOrInside(dir, target))) {
      throw new Error(tr('Choose a directory outside the normal and configured app profiles.', 'Elige un directorio fuera de los perfiles habituales y configurados de la aplicación.'));
    }
  }
  return target;
}

function prepareBuild() {
  if (existsSync(path.join(repo, 'packages/sheets/dist/index.js')) &&
      existsSync(path.join(repo, 'apps/desktop/dist/agent-plugins/action-items/plugin.json')) &&
      existsSync(path.join(repo, 'apps/desktop/dist/agent-plugins/difm-calendar/index.mjs'))) return;
  const build = ['--filter', 'difm-desktop', 'run', 'prebuild:main'];
  execFileSync('pnpm', build, { cwd: repo, stdio: 'inherit', shell: process.platform === 'win32' });
  execFileSync(process.execPath, ['apps/desktop/scripts/bundle-agent-plugins.ts'], { cwd: repo, stdio: 'inherit' });
}

async function main() {
  const { values } = parseArgs({ options: { 'user-data': { type: 'string' }, force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) { console.log(use); return; }
  if (!values['user-data']?.trim()) throw new Error(tr(`Usage: ${use}`, `Uso: ${use}`));
  const target = checkTarget(values['user-data']);
  mkdirSync(target, { mode: 0o700, recursive: true });
  const leaseFile = '.difm-running.json';
  const entries = () => readdirSync(target).filter((name) => name !== leaseFile);
  const requireEmpty = () => {
    if (!values.force && entries().length) throw new Error(tr('The directory is not empty. Use an empty directory or pass --force.', 'El directorio contiene archivos. Usa un directorio vacío o agrega --force.'));
  };
  requireEmpty();
  claimProfile({ userData: target, mode: 'Browser' });
  requireEmpty();
  const manifest = path.join(target, profileFile);
  if (entries().includes(profileFile)) {
    console.log(tr('This directory already contains the demo seed.', 'Este directorio ya contiene los datos de demostración.'));
    return;
  }
  prepareBuild();
  const now = new Date();
  const { populateDemoProfile } = await import('../apps/desktop/scripts/demo/profile.ts');
  const data = await populateDemoProfile(target, now);
  writeFileSync(manifest, JSON.stringify({ version: 1, seededAt: now.toISOString(), ...data }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(tr(`Seeded the fictional Lantern Kelp profile in ${target}`, `Perfil ficticio de Lantern Kelp creado en ${target}`));
}

await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
