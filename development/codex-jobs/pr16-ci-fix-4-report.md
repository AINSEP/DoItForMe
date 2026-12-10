# PR 16 CI fix, round 4

Resolved all 15 listed findings in the app layer. Extracted focused helpers from approval handling, card rendering, schedule registration and persistence, command preparation, and PDF review and detection. Both browser policy modules now import `DesktopRunScope` from a shared types module. The shared Spanish catalog translates “Browser access” as “Acceso al navegador”.

- The prescribed Oxlint command passed on all changed TypeScript files. The repository lint, dependency boundary, and i18n scanners found zero findings affecting the listed files. Removed the obsolete `detectSignFields` allowance so the guard ratchet does not flag it as stale. No allowance was added or raised.
- `tsrs --noEmit` passed for desktop main and web and the commands, contracts, and PDF packages. The renderer and chat, documents, and tasks feature configs reported only unrelated existing diagnostics in `page-history.ts` and on CSS side-effect imports. No changed file had a type error.
- 59 existing targeted tests passed with `node --test` and tsx, including two chat-surface tests retried with temporary renderer preloads for Node 24.2. Three additional source-level PDF checks passed for signature overlap and limits, radio labels, and approval rows.
- No gates, full test suite, build, dev server, or push.
