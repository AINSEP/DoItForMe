# Security guidance rules

The JSON block configures the post-write and manual checks. Set `disabledRules` to any of these IDs.

- `hardcoded-secret`
- `dynamic-eval`
- `sql-concatenation`
- `tls-verification`
- `shell-injection`
- `world-writable`
- `unsafe-deserialization`
- `html-injection`

Add up to 12 `literalRules` objects with a unique `id` starting with `custom-` and `text` of 3–100 characters. Matching is case-sensitive. Use a placeholder when a rule concerns secrets.

```json
{
  "disabledRules": [],
  "literalRules": []
}
```
