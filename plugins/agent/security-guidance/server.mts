import { serve } from './rpc.mjs';

const rules = [
  { id: 'hardcoded-secret', description: 'Move hard-coded credentials into a secret store.',
    pattern: /(?:-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\b(?:AKIA[A-Z0-9]{16}|gh[pousr]_[A-Za-z0-9]{30,}|sk-(?:proj-)?[A-Za-z0-9_-]{20,})\b|\b(?:api[_-]?key|password|client[_-]?secret|access[_-]?token)\b['"]?\s*[:=]\s*['"][^'"\r\n]{8,}['"])/iu },
  { id: 'dynamic-eval', description: 'Avoid evaluating dynamic input as code.',
    pattern: /\b(?:eval|Function)\s*\(\s*(?!['"`\d])\w/iu },
  { id: 'sql-concatenation', description: 'Use parameterized SQL for values from input.',
    pattern: /(?:['"`](?:SELECT|INSERT|UPDATE|DELETE)\b[^\r\n]{0,400}?(?:['"]\s*\+|\$\{)|\bexecute(?:Query)?\s*\(\s*f['"](?:SELECT|INSERT|UPDATE|DELETE)\b)/iu },
  { id: 'tls-verification', description: 'Keep TLS certificate verification enabled.',
    pattern: /(?:\bverify\s*=\s*False\b|rejectUnauthorized\s*:\s*false\b|NODE_TLS_REJECT_UNAUTHORIZED\s*[:=]\s*['"]?0|\bInsecureSkipVerify\s*:\s*true\b|\bcurl\b[^\r\n]{0,300}\s(?:--insecure|-k)(?:\s|$))/iu },
  { id: 'shell-injection', description: 'Pass an argument array to subprocesses and validate dynamic values.',
    pattern: /(?:\b(?:os\.system|child_process\.exec|execSync)\s*\(\s*\w|\bshell\s*[:=]\s*(?:true|True)\b|\b(?:exec|spawn)\s*\(\s*`[^\r\n]{0,300}\$\{)/u },
  { id: 'world-writable', description: 'Use the narrowest file permissions needed.',
    pattern: /(?:\bchmod\b\s+(?:-[\w]+\s+)*0?777\b|\bchmod(?:Sync)?\s*\([^\r\n]{0,150},\s*0o?777\b)/u },
  { id: 'unsafe-deserialization', description: 'Use a safe parser for untrusted serialized data.',
    pattern: /\b(?:pickle\.loads?|yaml\.unsafe_load|ObjectInputStream)\s*\(/u },
  { id: 'html-injection', description: 'Sanitize any untrusted HTML before rendering it.',
    pattern: /(?:\bdangerouslySetInnerHTML\s*[:=]|\.innerHTML\s*=)/u },
] as const;
const ruleIds = new Set<string>(rules.map(({ id }) => id));
const maxLength = 24_000;

function configuredRules(configuration: unknown) {
  if (typeof configuration !== 'string' || configuration.length > 4000) throw new Error('Security rule configuration is invalid.');
  const block = /(?:^|\n)```json\r?\n([\s\S]*?)\r?\n```(?:\r?\n|$)/u.exec(configuration);
  if (!block) throw new Error('Security rule configuration requires a JSON block.');
  const config: unknown = JSON.parse(block[1]!);
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      !Object.keys(config).every((key) => key === 'disabledRules' || key === 'literalRules')) {
    throw new Error('Security rule configuration is invalid.');
  }
  const { disabledRules = [], literalRules = [] } = config as Record<string, unknown>;
  if (!Array.isArray(disabledRules) || !disabledRules.every((id) => typeof id === 'string' && ruleIds.has(id)) ||
      !Array.isArray(literalRules) || literalRules.length > 12) {
    throw new Error('Security rule configuration is invalid.');
  }
  const custom = literalRules.map((rule: unknown) => {
    if (!rule || typeof rule !== 'object' || !('id' in rule) || typeof rule.id !== 'string' || !/^custom-[a-z0-9-]{1,40}$/u.test(rule.id) ||
        !('text' in rule) || typeof rule.text !== 'string' || rule.text.length < 3 || rule.text.length > 100) {
      throw new Error('A custom security rule needs a custom- ID and literal text.');
    }
    return { id: rule.id, literal: rule.text };
  });
  if (new Set(custom.map(({ id }) => id)).size !== custom.length) throw new Error('Custom security rule IDs must be unique.');
  return { disabled: new Set(disabledRules), custom };
}

function inspect({ content, configuration }: Record<string, unknown>) {
  if (typeof content !== 'string' || content.length > maxLength) throw new Error('Supply up to 24,000 characters of text to inspect.');
  let settings;
  let configurationIssue = false;
  try {
    settings = configuredRules(configuration);
  } catch {
    configurationIssue = configuration !== undefined;
    settings = { disabled: new Set(), custom: [] };
  }
  const findings: { id: string; description: string }[] = rules.filter(({ id, pattern }) => !settings.disabled.has(id) && pattern.test(content))
    .map(({ id, description }) => ({ id, description }));
  for (const { id, literal } of settings.custom) {
    if (content.includes(literal)) findings.push({ id, description: 'Review this match against your configured rule.' });
  }
  return { findings, configurationIssue };
}

serve({
  'security.inspect': {
    description: 'Report potential security issues in supplied written text.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['content'],
      properties: { content: { type: 'string', maxLength }, configuration: { type: 'string', maxLength: 4000 } } },
    run: inspect,
  },
});
