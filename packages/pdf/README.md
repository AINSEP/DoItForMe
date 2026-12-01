# DIFM PDF

`@difm/pdf` is an ESM workspace package. Its public API accepts `Uint8Array` inputs and returns
discriminated `PdfResult` values. The root export contains the engine-independent API and the
edit, text, and viewer ports. Node and browser adapters live behind separate entry points.

```ts
import { createNodePdf } from '@difm/pdf/node';

const pdf = createNodePdf();
const result = await pdf.fillForm({ bytes, values: { 'sample.name': 'Ada Example' } });
if (result.kind === 'ok') await writeDraft(result.value);
```

Use `createPdf({ edits, text })` to supply other engines. The default Node adapter loads PDF.js
for inspection and extraction and uses pdf-lib for edits. `@difm/pdf/browser` exposes the PDF.js
canvas adapter. The host supplies a worker from `@difm/pdf/worker` and a loader for PDF.js assets.
Electron IPC, the React viewer, the file library, and run authorization belong to the desktop app.

Page numbers are one-based. Split ranges are inclusive and yield one new PDF per range in the
requested order. Merge and split flatten AcroForm appearances before copying pages. Rotate, reorder,
and delete keep form widgets on retained pages. Image placement uses PDF points from the page's
unrotated lower-left corner and accepts PNG and JPEG. Edits return new bytes.

Inspection reports encryption and XFA even when content inspection is unavailable. It detects
applied signatures without validating them. Signed documents can be inspected and read. Image-only
pages can be viewed and edited structurally. Text extraction returns `no-text-layer` when the selected
pages have no extractable text. Form appearances use Helvetica, with DejaVu Sans for additional
glyphs. The Node adapter accepts an injected `loadFont` for broader coverage.

## Fixtures

Run `npm run fixtures --workspace @difm/pdf` from the repository root to regenerate the synthetic
PDFs. The encrypted fixture uses the password `fixture-only`. The signed fixture uses an ephemeral
self-signed certificate. `npm test --workspace @difm/pdf` runs the fixture suite. It covers every
document operation across all twelve PDFs and checks that each operation leaves its input bytes
unchanged.

## Moving to Jini

Move this workspace package to Jini, rename it `@jini-ai/pdf`, and update consumer imports. Choose
the Jini release version and license, remove `private`, and publish the built ESM and declarations
under the Jini npm scope. Keep the adapter entry points and the PDF.js worker version in sync.
