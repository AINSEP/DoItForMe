# Browser visual guidance

Verified against `origin/main` at `d49b6c787495383f57d9f66cc06ff55767b768b1`.

The interactive prompt described browser use in terms of websites and directed the assistant to snapshots without asking it to gather visual evidence. With a selected browser, the prompt now asks the assistant to open the target, take screenshots, and inspect video frames when the tools and player permit it. The shared-tab and built-in browser paths mask video in screenshots. Browser selection, sharing, masking, and approvals retain their existing rules.

The unavailable prompt and the AINSEP withdrawal notice both tell the assistant to avoid claiming browser inspection. The focused test covers all four browser choices and the unavailable path.

The baseline desktop ranker returned AINSEP's screenshot operation first for both “browser screenshot” and “watch or analyze a video video frames browser screenshot” when fed the companion's published browser descriptors. It also returned browser operations for “look at a page.” This isolated ranking check does not establish which descriptors were visible on the reported turn. A live reproduction would need the selected provider and run-scoped catalog from that turn. The Jini export index and capability table confirm that ranking and MCP federation use existing Jini entry points. No ranking changes were needed for the reproduced queries.

## Local verification

- The checkout, Node 24, pinned pnpm 10.33.2, frozen dependency install, workflow guard, React hooks check, and guard fixtures passed.
- The headless dependency and FFmpeg install commands could not run with system privileges. FFmpeg was already installed. The pinned Playwright Chromium download was denied by the environment, and the workflow's tool coverage command requires unavailable Xvfb.
- The full test command reached the browser and desktop suites. The browser suites reported nine failures due to missing pinned Chromium. Eight passed on retry with the tests' supported distro Chromium override. The watch-window fixture requires bundled Chromium.
- The initial gates run flagged the extra branch in `browserRunGuidance`. The final prompt attaches visual guidance to the existing selected-browser entries. The focused test and `check:quick` passed after that change.
