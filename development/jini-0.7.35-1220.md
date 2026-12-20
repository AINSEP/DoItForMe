# Jini 0.7.35 upgrade verification

The base was `8869b8499186a334de0bd00e3955c6812daabd56`. The revised MCP tests produced 8 passes and 2 failures on the base. Both failures showed caller-based hiding. The upgraded branch passed all 16 focused command surface, approval, and agent inventory tests. All seven FileDrop tests passed with the canonical UI import.

Regular and frozen installs passed with pnpm 10.33.2. The UI package stays at 0.7.34 while npm promotion is pending. Canvas 0.7.35 reports an unmet UI peer, and File Processor reports the existing jsdom peer mismatch.

The pull request records the full-suite, gates, tool-coverage, and line, branch, and function coverage results.
