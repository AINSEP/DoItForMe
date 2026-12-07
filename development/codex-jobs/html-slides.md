> **Owner, 2026-12-06: the slides must be high quality.** A test deck looked like "AI slop". The AI did receive Jini's `slide-design` guide, but the editor only allows fixed layouts (bullets, two-column).
> - The goal is AI-written HTML slides that look designed and export well to PDF and PNG, plus PPTX if the old work has it.
> - Follow `@jini-ai/agent-plugins/slide-design` (storyline, one point per slide, layout and charts).
> - The AI writes and edits slide HTML through typed commands. Keep the existing deck commands working, or migrate them in the same change.
> - Use Electron capture for export before adding any dependency.
>
> **Local run (2026-12-06):** if `origin/old/html-slides` is missing locally, run `git fetch origin old/html-slides`. Do NOT run evals or test suites, and do not hand-check in a browser. Run `npm run gates`. Commit; do not push.

> **Codex Cloud run.** The "no local checks" rule does not apply in the cloud: run `npm run gates`. No `npm test`/vitest/e2e/evals. Push your branch and open a PR against `main`.

# Job: bring the old html-slides work up to date
Source branch: `origin/old/html-slides`. Create `codex/html-slides-refresh` from current `main` and port that work onto it. Main has moved a lot: follow current structure, theme and commands, and drop anything main already does.
Every user action needs a registry command and parity entry. Never commit personal data or real documents as fixtures or screenshots.
Hand-check in browser mode with a throwaway data dir. Report what works, what is unverified, and anything dropped in development/html-slides-refresh-2026-12-05.md.
