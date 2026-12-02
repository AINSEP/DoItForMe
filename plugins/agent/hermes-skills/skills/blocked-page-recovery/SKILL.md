---
name: blocked-page-recovery
description: "Use when a fetch fails: 403/429, paywall, WAF, bot wall."
version: 1.0.0
author: Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [Research, Archives, Wayback, Paywall, WAF, Fallback]
    related_skills: [grounded-citations]
---

# Blocked-Page Recovery

If a public text fetch fails, record the URL and failure. Prefer the publisher's official API, public press release, repository, or equivalent accessible primary source. An independently accessible public archive can support a historical claim. Keep the original URL and label the archive's capture date and URL separately. Clearly distinguish independent corroboration from a mirror of the same original.
Use `web.fetch` for each public URL. If no public copy or independent source is verifiable, say what was unavailable and limit the conclusions. Never treat empty content, a generic response, or a snippet as a successful retrieval.
