# Overnight work · 2026-12-01 · Lane B

## Job 2 · Library

DIFM now has **Library → Media** and **Library → Documents**. Files can be imported by picker or drop, searched by name or tag, exported as copies, and deleted after confirmation. Media has thumbnail cards and a video player. Documents open PDFs in the existing viewer. One item can be attached to multiple tasks, and task details show linked files and offer **Import and attach**.

Original bytes are stored by SHA-256 under `userData/library/`. The catalog and links live in `library_items` and `library_links` in `app.db`. Reimporting identical bytes can create another item with its own name and tags while reusing the stored file. The PDF migration moves the existing BLOBs into the same store and retains UUIDs and the saved sharing and draft states. Previously shared PDFs also participate in shared Library metadata search. PDF tools still require the shared PDF or LIB reference in the current message.

The run-scoped MCP path exposes `library_search`, `library_get`, `library_save_artifact`, and `library_link`. Search covers explicitly shared items and artifacts created in the current chat. Tools return opaque LIB references. Supported UTF-8 documents can include a bounded text excerpt. Link targets can be tasks, the current chat, or enabled plugins.

### Files and commits

- `0042354` **Add content-addressed Library workspace package** introduces the public service and ports, the injected Jini SQLite adapter, content-addressed disk storage, and the Sharp and FFmpeg adapters under `packages/library/`.
- **Wire Library into the desktop and assistant** adds `apps/desktop/src/main/library-wiring.ts`, `main/library/`, `contracts/library.ts`, and `renderer/pages/library/`. It registers the feature in the preload, sidebar, task details, PDF workflow, and existing run-tool registry.

### Owner walkthrough

1. Open **Library → Media**. Drop an image and a video or choose **Import files**. Select the video to open the player.
2. Open **Library → Documents**. Import a PDF, select it, add a tag, and reopen it through the tag filter. Use **Save a copy** to export. **Work → PDFs** can still edit and export PDF form copies.
3. In a file's details, choose a task and click **Attach to task**. Repeat with a second task. Open each task under **Tasks → All Tasks** and check **Linked files**. Try **Detach** on one task, then use **Delete** from the Library to review its confirmation.
4. On a file, click **Share with assistant** and **Copy reference**. In a Codex or Claude chat, ask the assistant to look up that reference. Ask it to save a short Markdown artifact, then check **Documents** for the new file.

### Gaps and Jini requests

- Video posters and duration depend on local FFmpeg and ffprobe. Playback depends on Electron's supported codecs. Unsupported image formats or unavailable codecs show a preview fallback.
- The import cap is 512 MB per file. The existing PDF viewer cap is 64 MB. Assistant artifact saves accept up to 32 KB of inline content through the current run bridge.
- Jini can extract the shared media codec and MIME adapters from the CMS into lean host-neutral entry points, with codec discovery for macOS and Windows.
- DIFM needs a published run-scoped artifact resolver that streams authorized outputs by opaque reference. That would let large native-engine and provider outputs enter the Library through the same tool. The package README records what can move to `@jini-ai/library`.
- Verification covered `npm run gates`, `npm run typecheck`, and `npm run build`, including the Library package checks. Runtime, installer, and live-tool verification are pending under the overnight rules.
