# PDF fill-and-sign test runner (browser mode, no human clicking)

Drives the real app with Playwright's bundled Chromium: imports a fresh copy of a PDF, opens it, asks the assistant to fill and sign it, approves every approval card by itself, downloads the signed copy, renders every page to PNG and checks where the marks landed.

```
node development/pdf-tests/run.mjs \
  --pdf ~/DIFM-samples/pdfs/nda-clean.pdf \
  --out ~/DIFM-samples/runs/<date> \
  [--persona "Sam Rivera|100 Example St|Springfield, IL 62701|000-00-0000"] \
  [--prompt "custom prompt"] [--panel side|main] [--base http://localhost:5194] \
  [--timeout 300] [--headless] [--debug]
```

Start the app first, on its own port and data folder (never 5176, never the owner's data):
`DIFM_DEV_PORT=5194 DIFM_USER_DATA_DIR=$(mktemp -d) pnpm run dev` (run it detached; it must outlive your shell).
The first run in a new data folder needs a saved signature: open any PDF, Sign tab, adopt "Sam Rivera" / "SR" once.

## Cases
`--case fill` (default), `--case baddate` (asks for 13/45/2026, then corrects it), `--case firstsign` (point `--base` at an app started with an EMPTY data folder, to test first-time signing; use a port nobody else is using).
The run uses the shared harness `evals/lib/chat-check.mjs`; tool calls per turn go to `<tag>-turn<N>-tools.txt`.

## What it does
1. Copies the input to `--out` under a unique name and imports that copy, so every run starts from an unsigned document.
2. Sends the prompt in the side panel (or the main Chat page).
3. Approval cards are MCP-UI iframes (`/__difm/mcp-ui-sandbox`). The runner polls every frame and clicks the card's primary button the moment it shows ("Save signed copy", Confirm, Approve, Allow). It records how long each card was up. If no card could be clicked and the chat says it expired, the result is `BLOCKED-HARNESS`, never an app failure.
4. Downloads the signed copy through the viewer's Download button (a real browser download).
5. Renders original and signed pages with pdf.js at 2x, diffs the pixels to find every placed mark (text, signature, image), and checks:
   - a mark must not overlap printed text (blank runs of underscores do not count; their labels do);
   - a mark must sit 0 to 4 pt above the nearest printed line below it (underscores or drawn rules); marks with no line nearby are reported without a gap;
   - page count must not change (an added certificate page is reported).
6. Writes, in `--out`: `<tag>-result.json`, `<tag>-run.log`, `<tag>-chat.txt` (full chat text), `<tag>-signed.pdf`, `<tag>-signed-p<N>.png` for every page, and step screenshots.

## Results
`PASS`, `FAIL-GEOMETRY` (overlap, bad gap or page count), `FAIL-APP` (approved, but nothing was saved), `FAIL-NO-APPROVAL`, `BLOCKED-HARNESS`, `ERROR`. Exit code 0 only for `PASS`.

## Privacy
Inputs and outputs of the owner's PDFs stay under `~/DIFM-samples/`. Never commit them, their text or their PNGs. The runner refuses the owner's data folder and port 5176.
Always open a few of the PNGs and look at them; the geometry check is a guide, not a replacement for eyes.
