import { buildLibraryTools } from '../../library/tools.ts';
import { mediaTools } from '../../library/media-tools.ts';
import { buildSheetTools } from '../../sheets/tools.ts';
import type { DesktopLibrary } from '../../library-wiring.ts';
import type { DesktopRunScope } from '../../desktop-agent-turn-policy.ts';
import { workspaceFileGrants } from '../../workspace-files.ts';
export { startDesktopLibrary, registerDesktopLibrary as mountLibrary } from '../../library-wiring.ts';
export { registerTranscriptionCommands } from '../../library/transcription.ts';

export function libraryCommands({ library, tasks, packages, scopeOf }: {
  library: DesktopLibrary; tasks: Parameters<typeof buildLibraryTools>[0]['tasks'];
  packages: Parameters<typeof buildLibraryTools>[0]['packages'];
  scopeOf: (input: { runId: string }) => DesktopRunScope | null;
}) {
  const access = { chatForRun: (input: { runId: string }) => scopeOf(input)?.libraryChatId,
    approvedFiles: (input: { runId: string }) => workspaceFileGrants(scopeOf(input)) };
  return [...buildLibraryTools({ ...library, tasks, packages, ...access }),
    ...buildSheetTools({ ...library, ...access }), ...mediaTools({ ...library, scopeOf })];
}
