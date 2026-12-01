# PDF libraries for DIFM

Evaluated 2026-11-30 against published packages and upstream documentation.

**Keep PDF.js for the viewer and text extraction, and pdf-lib for editing.** The PDF.js display
API covers DIFM's viewer, and its text extraction also runs in Node. Sharing the parser keeps
search and extraction consistent. EmbedPDF's ready-made viewer would save UI work for a broader
annotation, redaction or signing workflow. For this scope, adding its PDFium runtime alongside
PDF.js would add a second parser, more assets and another update surface. Keep a viewer port so
either engine can be used later.

| Capability | EmbedPDF 3.4.0 | PDF.js 6.5.438 + pdf-lib 1.17.1 |
| --- | --- | --- |
| License | Local viewer and engine packages are Apache-2.0 in v3, replacing the v2 MIT license. PDFium and bundled components have their own notices. The optional CloudPDF server uses FCL-1.0-ALv2. | Apache-2.0 for PDF.js, MIT for pdf-lib. |
| Maintenance | v3.4.0 published Nov 25, 2026, with recent releases across the engine and viewer. | PDF.js 6.5.438 published Nov 1, 2026 and actively maintained. pdf-lib 1.17.1 was published Nov 6, 2021. Keep its usage behind an adapter and use fixture tests for engine updates. |
| Size | npm unpacked sizes are 35.6 MB for the ready-made viewer, 7.8 MB for the engine wrapper and 13.0 MB for the separate WASM runtime package. These sizes overlap and should not be added. The docs quote about 3 MB compressed for the browser engine. | npm unpacked sizes are 37.6 MB for pdfjs-dist and 19.5 MB for pdf-lib, including alternate builds and assets. The renderer uses one display build and worker plus supporting assets. pdf-lib ships a roughly 0.53 MB minified browser bundle, before gzip. |
| Electron and Node | React or headless plugins in Electron's Chromium renderer. The engine uses a worker and PDFium WASM in browsers, and has native macOS and Windows packages with a WASM fallback in Node. | PDF.js display in Chromium and legacy build for headless Node extraction. pdf-lib works in Node and browsers with no native edit dependency. |
| View, search, extract | Render, search and selection plugins, with engine text extraction and character geometry. | PDF.js renders to canvas and extracts page text. Its stock viewer has find and selectable text. DIFM searches via the same extraction API. |
| AcroForm fill and flatten | Form plugin and engine field API. Page flattening can paint forms and annotations into page content. | PDF.js renders and fills forms in its viewer. pdf-lib reads and edits AcroForm fields and regenerates and flattens appearances. A font with coverage is needed beyond WinAnsi. |
| Annotate and redact | Annotation and stamp plugins plus a dedicated content-removing redaction API. | PDF.js viewer provides annotation editing. pdf-lib supports content drawing and low-level object access. Neither provides a dedicated secure-redaction API. |
| Merge, split, page ops and images | Engine inserts and extracts pages with fields, rotates, reorders and deletes pages. PNG/JPEG can be used as stamps. | PDF.js has viewer page editing. pdf-lib copies pages, rotates and deletes, and embeds/draws PNG and JPEG. Form appearances need explicit handling when copying pages across documents. |
| Signatures | Signature plugin and engine can prepare and inspect digital signatures. The signature package signs and verifies with supplied keys and certificates. | PDF.js renders signatures and has a visual signature editor. pdf-lib identifies signature fields but has no digital signing or verification API. DIFM blocks edits to signed PDFs. |
| Encrypted, XFA and scanned | Password opening is supported. It detects XFA and works with regular fields without running XFA. Scans render, and text search needs a text layer. | PDF.js supports password prompts and optional XFA rendering. pdf-lib does not decrypt or edit XFA. Scans render, and extraction requires a text layer. DIFM returns typed outcomes for these cases. |

EmbedPDF's ready-made viewer includes document management, rendering, search, selection,
forms, annotations, redaction, signatures, page editing, stamps, attachments, metadata, fonts,
outlines, measurement, actions and other shell and interaction plugins.
[EmbedPDF licensing](https://github.com/embedpdf/embed-pdf-viewer/blob/main/LICENSING.md),
[releases](https://github.com/embedpdf/embed-pdf-viewer/releases),
[viewer plugins](https://www.embedpdf.com/docs/viewer/angular/code/plugins),
[engine](https://www.embedpdf.com/docs/engine),
[Node setup](https://www.embedpdf.com/docs/engine/setup),
[forms](https://www.embedpdf.com/docs/engine/forms),
[pages](https://www.embedpdf.com/docs/engine/documents/pages),
[signatures](https://www.embedpdf.com/docs/engine/forms/signatures).

PDF.js provides DIFM's rendering and text adapters. pdf-lib provides form inspection, editing,
image placement and structural operations. DIFM does not expose annotation, redaction or signing
in this release.
[PDF.js releases](https://github.com/mozilla/pdf.js/releases),
[PDF.js display API](https://mozilla.github.io/pdf.js/api/),
[pdf-lib repo and limitations](https://github.com/Hopding/pdf-lib),
[pdf-lib form API](https://pdf-lib.js.org/docs/api/classes/pdfform),
[pdf-lib npm distribution](https://www.npmjs.com/package/pdf-lib).

- **MuPDF.js 1.28.6** is an actively published Artifex WASM binding (14.3 MB unpacked). It supports
  rendering, search and extraction, annotations and structural edits in browsers and Node. Its
  AGPL-3.0-or-later terms carry copyleft obligations for distribution and covered network use.
  Avoid taking on those obligations or requiring an Artifex commercial license for this module.
  [Artifex docs](https://mupdfjs.readthedocs.io/en/latest/), [official npm package](https://www.npmjs.com/package/mupdf).
- **qpdf 12.4.2** is an actively maintained Apache-2.0 CLI and C++ library with official macOS and
  Windows binaries. It's a candidate for user-authorized decryption or repair and can assemble
  pages. It has no renderer, OCR or text extraction. The official project distributes binaries
  outside npm. This release only uses a published third-party qpdf WASM package to generate the
  encrypted test fixture.
  [qpdf repo](https://github.com/qpdf/qpdf), [CLI manual](https://qpdf.readthedocs.io/en/stable/cli.html),
  [release assets](https://github.com/qpdf/qpdf/releases),
  [fixture generator package](https://www.npmjs.com/package/@neslinesli93/qpdf-wasm).

Package versions, licenses and unpacked sizes were verified against npm registry metadata. Unpacked
sizes measure the published artifacts, without estimating DIFM's bundled download size.
[EmbedPDF viewer](https://www.npmjs.com/package/@embedpdf/viewer),
[EmbedPDF engine](https://www.npmjs.com/package/@embedpdf/engine),
[EmbedPDF WASM](https://www.npmjs.com/package/@embedpdf/engine-runtime-wasm32),
[pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist).
