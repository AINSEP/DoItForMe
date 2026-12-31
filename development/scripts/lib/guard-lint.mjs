import { existsSync } from 'node:fs';
import path from 'node:path';
import { extractComments } from '@jini-ai/devops/host-checks';
import { ESLint } from 'eslint';
import { makeConfig, oldMetricScope, paletteFiles } from '../../../apps/desktop/eslint.config.mjs';
import { code, desktopRenderer, finding, fingerprint, nodeAt, parseSource, readSource, symbolAt } from './guard-source.mjs';

const metrics = new Set(['sonarjs/cognitive-complexity']);

const pluginRenderer = /^plugins\/agent\/[^/]+\/src\/react\//u;

function lintTarget(file) {
  const workspace = /^(?:packages|features)\/[^/]+\/src\//u.test(file);
  if (file.endsWith('.css')) return (desktopRenderer.test(file) || workspace || pluginRenderer.test(file)) && !paletteFiles.includes(file);
  return oldMetricScope.test(file) || (workspace && code.test(file)) || (pluginRenderer.test(file) && file.endsWith('.tsx'));
}

function metricValue(id, message) {
  if (!metrics.has(id)) return 1;
  // A rule's wording is part of its measurement contract. Do not silently fall back to severity.
  const marker = /from\s*(\d+)/iu;
  const measured = Number(marker.exec(message)?.[1]);
  if (!Number.isSafeInteger(measured) || measured < 1) throw new Error(`Cannot read ${id} measurement: ${message}`);
  return measured;
}

function lintFinding(file, report, ast, cssLine) {
  const { ruleId, message, messageId, line, column } = report;
  const pos = ast ? ast.getPositionOfLineAndCharacter(line - 1, column - 1) : 0;
  const node = ast ? nodeAt(ast, pos) : undefined;
  const symbol = node ? symbolAt(node) : '<css>';
  const rule = `lint/${ruleId}`;
  const details = metrics.has(ruleId) ? ''
    : `:${message}:${fingerprint(report.evidence ?? node?.getText(ast) ?? cssLine)}`;
  return finding(rule, file, `${symbol}:${messageId}${details}`, { value: metricValue(ruleId, message), line, column, message });
}

// ESLint returned suppressed findings to this guard. Oxlint omits them, so
// keep inline directives from hiding a migrated rule or the entire file.
function disabledMetrics(file, source) {
  if (!source?.includes('lint-disable')) return [];
  const migrated = /\b(?:complexity|max-lines-per-function|max-depth|no-empty)\b/u;
  return extractComments(source).flatMap(({ startLine, text }) => {
    const directive = /(?:\/\/|\/\*)\s*(?:oxlint|eslint)-disable(?:-next-line|-line)?\b([^\n]*)/u.exec(text);
    if (!directive) return [];
    const rules = directive[1].split(/--|\*\//u)[0].trim();
    if (rules && !migrated.test(rules)) return [];
    return [`${file}:${startLine} Keep the migrated Oxlint rules enabled.`];
  });
}

export async function scanLint(root, files, { dialogOnly = false } = {}) {
  const targets = files.filter(lintTarget);
  if (!targets.length) return { findings: [], hard: [] };
  const config = makeConfig(root);
  const lint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    // The dialog rule uses syntax alone. Avoid starting the renderer type service for a quick check.
    overrideConfig: dialogOnly ? config.filter((entry) => entry.rules?.['difm/dialog-close']) : config,
    warnIgnored: false,
  });
  const results = await lint.lintFiles(targets);
  const findings = [];
  const hard = [];
  for (const result of results) {
    const file = path.relative(root, result.filePath).split(path.sep).join('/');
    const source = code.test(file) ? readSource(root, file) : null;
    if (!dialogOnly) hard.push(...disabledMetrics(file, source));
    const ast = source === null ? null : parseSource(file, source);
    const css = ast ? [] : readSource(root, file).split('\n');
    for (const report of [...result.messages, ...result.suppressedMessages]) {
      if (report.fatal || !report.ruleId) {
        hard.push(`${file}:${report.line ?? 1} ${report.message}`);
        continue;
      }
      const row = lintFinding(file, report, ast, css[(report.line ?? 1) - 1] ?? '');
      if (report.ruleId === 'no-restricted-imports') hard.push(row);
      else findings.push(row);
    }
  }
  return { findings, hard };
}

export function legacyRendererCeiling(root, rows) {
  const file = 'development/parity/renderer-effects-baseline.json';
  if (!existsSync(path.join(root, file))) throw new Error('The post-R0a renderer effect allowance is missing.');
  const ceiling = JSON.parse(readSource(root, file));
  const counts = new Map();
  const hard = [];
  for (const row of rows.filter(({ rule }) => rule === 'lint/difm/renderer-effects')) {
    if (!/^apps\/desktop\/src\/renderer\//u.test(row.file) && !row.file.endsWith('.ts')) continue;
    const name = row.file.replace(/^apps\/desktop\/src\/(?:renderer\/)?/u, row.file.includes('/src/features/') ? '../' : '');
    const effect = /\((.*)\)\./u.exec(row.message)?.[1];
    const key = JSON.stringify([name, effect]);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    if (count > (ceiling[name]?.[effect] ?? 0)) hard.push(row);
  }
  return hard;
}
