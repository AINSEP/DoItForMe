import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const desktop = path.resolve(import.meta.dirname, '..');
const source = path.resolve(desktop, '../../plugins/agent');
const output = path.join(desktop, 'dist', 'agent-plugins');
mkdirSync(output, { recursive: true });
for (const entry of readdirSync(source, { withFileTypes: true })) {
  const directory = path.join(source, entry.name);
  if (entry.name === 'catalog.json') cpSync(directory, path.join(output, entry.name));
  if (entry.isDirectory() && existsSync(path.join(directory, 'plugin.json'))) {
    const destination = path.join(output, entry.name);
    cpSync(directory, destination, { recursive: true });
    for (const script of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (script.isFile() && script.name.endsWith('.mts') && !script.name.endsWith('.d.mts')) {
        const input = path.join(script.parentPath, script.name);
        const outputFile = path.join(destination, path.relative(directory, input).replace(/\.mts$/u, '.mjs'));
        const { outputText } = ts.transpileModule(readFileSync(input, 'utf8'), {
          fileName: input, compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.NodeNext },
        });
        writeFileSync(outputFile, outputText);
        execFileSync(process.execPath, ['--check', outputFile], { stdio: 'inherit' });
      }
      if (script.isFile() && script.name.endsWith('.mjs')) {
        execFileSync(process.execPath, ['--check', path.join(script.parentPath, script.name)], { stdio: 'inherit' });
      }
    }
  }
}
