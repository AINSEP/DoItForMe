# Savant eval fixes for PR #58

The fix branch is based on Savant revision `09859ea5` from `claude/difm-savant-integration-1213`. The verification used synthetic fixtures.

| Findings | Before, pass / fail | After, pass / fail |
|---|---:|---:|
| E07, E03, C01 | 20 / 2 | 22 / 0 |
| E08, E09, E04, C03 | 4 / 4 | 8 / 0 |
| E02, C04 | 11 / 2 | 13 / 0 |
| C06 | 0 / 2 | 2 / 0 |
| E05, C05 | 0 / 1 | 1 / 0 |
| E06, C02 | 0 / 3 | 3 / 0 |
| E01, sensitive information in logs and reports | 13 / 1 | 14 / 0 |

The stage and renderer regressions exercise entry points introduced by the refactors. The Savant runner measured 99 for `runOne` and 15 for `beforeTurn` under ESLint’s classic complexity rule. The Savant renderer collector retained 30 entries of 500 characters across cases in an isolated probe.

Compatibility assertions require a synchronous boolean. The support list retains OpenCode evidence for the existing provider-model checks, while the live runner retains its engine admission list. The reused renderer retains up to 20 diagnostics per case, each bounded to 240 characters, with a count of additional errors.

Jini check: `@jini-ai/core/redaction` (`redactSecrets`, `redactValue`) and `@jini-ai/core/text` (`sanitizeUntrustedText`).
