# Jini request: minimum length for exact-secret redaction (2026-12-09)

From: DoItForMe (builder2, owner UI batch 1209b, item 0). DIFM did not edit Jini.

## Problem
`redactSecrets` in `@jini-ai/core` (0.7.11) accepts `exactSecrets` and replaces every occurrence of each value with `[REDACTED]`. There is no minimum length. When an app passes a short or ordinary-word value, normal chat text gets mangled:
- a 2-letter value such as `ad` turns "added" into "[REDACTED]ded";
- a password that is also a name, such as `Jordan`, hides that name everywhere.

The owner saw this in DIFM: replies in chat and in the side panel lost letters inside ordinary words.

## 5 Whys
1. Why did "added" show as "[REDACTED]ded"? The 2-letter value `ad` was in the exact-secret list (`packages/contracts/src/redaction.ts`, the `rememberSecret` that existed before this fix).
2. Why was it in the list? DIFM remembered every non-empty saved vault value, and nothing ever forgot one, not even after Trash.
3. Why was there no floor? Neither DIFM nor Jini's `redactSecrets({ exactSecrets })` checks length. Jini matches any substring.
4. Why does that matter for every app? Each Jini app that feeds vault values into `exactSecrets` has the same exposure.
5. Root: exact-match redaction has no shared minimum-length rule. Layer: Jini (`@jini-ai/core` redaction), and DIFM's wiring on top of it.

## DIFM fix (app layer, done)
- `exactRedactable()` in `packages/contracts/src/redaction.ts` skips values shorter than 8 characters, and letters-only values shorter than 12. Pattern redaction (`sk-…`, bearer tokens) still applies.
- The Secrets page has a per-secret "Redact in chat" toggle, off by default. Values that are too short can't be turned on.
- Trash forgets a value; restoring brings it back.

## Ask for Jini
1. Add an optional minimum to `redactSecrets`, for example `exactSecrets: { values, minLength?: number, minLettersOnlyLength?: number }`, or export a shared `exactRedactable(value)` predicate.
2. Consider matching exact secrets only on token boundaries when a value is purely alphanumeric. A value inside a longer word is almost never a leak.
3. Document in the redaction README that `exactSecrets` should never hold short or dictionary-like values.

Callers that need short values redacted on purpose, such as DIFM's MCP stdio guard in `external-mcp-credentials.ts`, should keep a way to opt out of the minimum.
