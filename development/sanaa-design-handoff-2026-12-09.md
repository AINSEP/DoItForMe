# DIFM Design handoff for Sanaa Studio

DIFM's Studio → Design let users and the assistant work on the same canvas. A board held static HTML/Tailwind screens in phone, tablet, or desktop frames. The assistant could build screens one at a time, duplicate variants, apply a shared palette and typography, connect screens with arrows, and place images and notes. Users could move screens by hand, mark up one screen, and send the markup to the assistant for revision. Boards could be exported to Library as standalone HTML or React.

The **Add sample designs** action created a fresh, editable Samples board with 12 phone screens. Editorial Mono was a high-contrast reading app, Quiet Luxury was a warm serif watch boutique, and Technical Mono was a dark finance app with tabular numbers. Each direction showed four related states using inline CSS, static device chrome, and local SVG artwork. The original sample directory includes Jenzi attribution and the Apache 2.0 license.

The last commit containing the page is `4886caeb704885793a183db51ed9a9770a09c6d7` (the parent of the removal). In that revision:

- `apps/desktop/src/renderer/pages/design/` and `features/views-design/src/react/design/` hold the canvas, dialogs, and markup flow.
- `features/views-design/src/adapters/design/` holds persistence, capture, export, and `samples/`. `features/views-design/src/core/design/guidance.ts` holds the assistant instructions.
- `packages/contracts/src/design.ts` and `features/views-design/src/tools/design/tools.ts` hold the schemas and commands. The command families cover board lifecycle and sample creation, screen editing and capture, style, sketch, image placement, markup, and export.
