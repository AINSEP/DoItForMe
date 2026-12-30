Expose plugins and tools without caller, agent, child, surface, tier or role filters or allowlists. Features default on. Require approval cards before spending, posting or publishing, sending, and deleting. Obtain consent before tracking or telemetry. Keep owner-route authentication, credential isolation from agent child processes, path-traversal protections, SSRF protections, and redaction. Record other safeguards as OWNER-DECIDE and preserve them until the owner rules.

# Browser checks in Codex Cloud

Run `bash scripts/install-cloud-chromium.sh` before any browser check. From
the repository root, capture its stdout and export it for the renderer and
the check in the same shell:

```bash
DIFM_CHROMIUM_PATH="$(bash scripts/install-cloud-chromium.sh)" || exit 1
export DIFM_CHROMIUM_PATH
```

The installer reuses Playwright Chromium when available, tries the Playwright
download, then looks for a usable distro Chromium or installs one through APT.
If system installation is unavailable, it can unpack the Chromium packages from
the configured Debian repositories into the user's cache. A successful fallback
is cached for later invocations. The script writes diagnostics to stderr.
You can also use `source scripts/install-cloud-chromium.sh` to set and export
the variable directly in your current Bash session.
