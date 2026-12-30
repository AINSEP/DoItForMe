import { ToolInputError } from '@jini-ai/core';
import type { FederationDeps } from '@jini-ai/mcp/federation';
import { maxMessageAttachments } from '@difm/contracts';
import { z } from 'zod';
import type { ExternalMcp } from '../adapters/external-mcp.ts';

/** Checks chosen Library files. `read` returns their bytes only while they still match what was listed. */
export type PluginFiles = (input: { ids: readonly string[]; runId: string }) => Promise<{
  listed: readonly string[]; read(): Promise<readonly { name: string; mime: string; base64: string }[] | undefined>;
}>;
export type ChosenFiles = Awaited<ReturnType<PluginFiles>>;

const fileIds = z.array(z.string().min(1).max(128)).min(1).max(maxMessageAttachments).refine((ids) => new Set(ids).size === ids.length);
type Call = { id: string; tool: string; arguments: Record<string, unknown> };

type Connection = NonNullable<ReturnType<ExternalMcp['catalog']>>;

// Jini's Gmail tools name one file as `fileId` when attaching and each draft file as `{ fileId, fileName }`.
function gmailFileIds(input: Call): unknown {
  const { fileId, files } = input.arguments;
  if (input.tool === 'mail.attach_file') return fileId === undefined ? undefined : [fileId];
  return Array.isArray(files) ? files.map((file) => (file as { fileId?: unknown } | null)?.fileId) : files;
}

// Gmail's attach tool names its one file as `fileId`.
/** Only a bundled plugin that declares a `files` argument is ever handed file bytes. */
function declaredFileIds(gmail: boolean, inputSchema: unknown, input: Call) {
  const properties = (inputSchema as { properties?: { files?: unknown; fileId?: unknown } } | undefined)?.properties;
  if (!properties?.files && !(gmail && properties?.fileId)) return undefined;
  return gmail ? gmailFileIds(input) : input.arguments['files'];
}

function chosenIds(connection: Connection, input: Call) {
  const tool = connection.tools.find((entry) => entry.name === input.tool);
  if (!connection.source.managedStdio || !tool) return undefined;
  const ids = declaredFileIds(connection.source.pluginId === 'gmail', tool.inputSchema, input);
  return ids === undefined ? undefined : { tool, ids };
}

/** Whether Library bytes would leave with this call, so it needs the card that names them. */
export function carriesFiles(connection: Connection, input: Call) {
  return Boolean(connection.source.managedStdio) && (input.arguments['files'] !== undefined || chosenIds(connection, input) !== undefined);
}

export async function chooseFiles({ mcp, files, input, runId }: { mcp: ExternalMcp; files?: PluginFiles; input: Call; runId: string }) {
  const connection = mcp.catalog({ id: input.id });
  const chosen = connection && chosenIds(connection, input);
  if (!connection || !chosen) return undefined;
  const ids = fileIds.safeParse(chosen.ids);
  if (!ids.success) throw new ToolInputError({ message: `Choose 1 to ${maxMessageAttachments} different Library files. Nothing was sent.` });
  if (!files) throw new ToolInputError({ message: 'Files cannot go with this tool. Nothing was sent.' });
  return files({ ids: ids.data, runId });
}

export function filesPreview(chosen: ChosenFiles) {
  return { title: 'Call an external integration', detail: 'These Library files go with this request.', confirmLabel: 'Allow request',
    rows: chosen.listed.map((value, index) => ({ label: `File ${index + 1}`, value })) };
}

/** The integration's own card names the files instead of their IDs. Delegated runs have no other card. */
export function confirmFiles(policy: Pick<FederationDeps, 'hostConfirmation' | 'confirmCall'> | undefined, { chosen, delegated }: {
  chosen: ChosenFiles; delegated: boolean;
}): Pick<FederationDeps, 'hostConfirmation' | 'confirmCall'> {
  const confirmCall = policy?.confirmCall;
  const hostConfirmation = policy?.hostConfirmation;
  return { ...policy, ...(delegated ? { hostConfirmation: (input) => {
    // A file card adds confirmation while preserving the danger style of a protected call.
    const required = hostConfirmation?.(input);
    return required === 'confirm-destructive' ? required : 'confirm';
  } } : {}),
    ...(confirmCall ? { confirmCall: ({ context, request }) => confirmCall({ context,
      request: { ...request, arguments: { ...request.arguments, files: chosen.listed } } }) } : {}) };
}

/** Request metadata the model cannot write. Throws before anything leaves when a file differs. */
export async function fileMetadata(chosen: ChosenFiles) {
  const approved = await chosen.read();
  if (!approved) throw new ToolInputError({ message: 'A file changed or was removed after approval, so nothing was sent.' });
  return { _meta: { 'difm/libraryFiles': approved } };
}
