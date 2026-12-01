import { cpSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent/apply-to-jobs');
const output = path.join(desktop, 'dist', 'agent-plugins');
mkdirSync(output, { recursive: true });
cpSync(source, path.join(output, 'apply-to-jobs'), { recursive: true });
