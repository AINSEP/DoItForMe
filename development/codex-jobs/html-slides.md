> **Codex Cloud run.** The "no local checks" rule does not apply in the cloud: run `npm run gates`. No `npm test`/vitest/e2e/evals. Push your branch and open a PR against `main`.

# Job: bring the old html-slides work up to date
Source branch: `origin/old/html-slides`. Create `codex/html-slides-refresh` from current `main` and port that work onto it. Main has moved a lot: follow current structure, theme and commands, and drop anything main already does.
Every user action needs a registry command and parity entry. Never commit personal data or real documents as fixtures or screenshots.
Hand-check in browser mode with a throwaway data dir. Report what works, what is unverified, and anything dropped in development/html-slides-refresh-2026-12-05.md.
