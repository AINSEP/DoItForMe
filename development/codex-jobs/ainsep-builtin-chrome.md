# Job: DoItForMe's own Chrome copy ships with AINSEP

Owner decision 2026-12-06. Read AGENTS.md first. Do not run evals/journeys/test suites; gates only.

## Goal
People see AINSEP working right away inside DoItForMe, then install it in their own Chrome later.
- The Chrome copy DoItForMe downloads/uses (the isolated-browser runtime; find it under browser settings and plugins/agent/computer-and-browser, plugins/agent/ainsep) starts with the AINSEP extension already loaded (unpacked at launch) and its own AINSEP companion registered for that copy's profile. No install step for the user. Its profile is persistent so site sign-ins stay.
- AINSEP is the only browser path the AI uses. In the built-in copy it is the default until the user connects AINSEP in their own Chrome; then the user's Chrome is preferred.
- The AI can explain this in plain words and offer the Chrome Web Store link (installUrl in plugins/agent/ainsep/companion.mts) for their own Chrome. Add the registry commands/read context needed (IRON RULE): status (which browser is active), switch between built-in copy and own Chrome, open the store page.
- Settings: one clear row showing "AINSEP in DoItForMe's Chrome (built in)" vs "AINSEP in your Chrome", with icon buttons + translated tooltips (en, es).
- Never touch the owner's real Chrome profile, port 5176 or userData. No keychain.

## Output
Code, parity entries in development/parity/route-tool-parity.json, report development/ainsep-builtin-chrome-2026-12-06.md. Commit with explicit git add; do not push.
