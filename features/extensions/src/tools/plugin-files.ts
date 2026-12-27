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

/** `files` lists Library items. `fileId` names one, for a tool that adds a single file. */
function chosenIds(input: Call) {
  const { files, fileId } = input.arguments;
  return files ?? (fileId === undefined ? undefined : [fileId]);
}

/** Only a bundled plugin that declares a `files` argument is ever handed file bytes. A `fileId` argument counts too. */
function takesFiles(connection: Connection, name: string) {
  const tool = connection.tools.find((entry) => entry.name === name);
  const schema = tool?.inputSchema as { properties?: { files?: unknown; fileId?: unknown } } | undefined;
  return connection.source.managedStdio && (schema?.properties?.files || schema?.properties?.fileId) ? tool : undefined;
}

export async function chooseFiles({ mcp, files, input, runId }: { mcp: ExternalMcp; files?: PluginFiles; input: Call; runId: string }) {
  const requested = chosenIds(input);
  if (requested === undefined) return undefined;
  const connection = mcp.catalog({ id: input.id });
  const tool = connection && takesFiles(connection, input.tool);
  if (!connection || !tool) return undefined;
  const ids = fileIds.safeParse(requested);
  if (!ids.success) throw new ToolInputError({ message: `Choose 1 to ${maxMessageAttachments} different Library files. Nothing was sent.` });
  if (!files || connection.grantFor(tool) !== 'write') throw new ToolInputError({ message: 'Files cannot go with this tool. Nothing was sent.' });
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
  return { ...policy, ...(delegated ? { hostConfirmation: () => 'confirm' as const } : {}),
    ...(confirmCall ? { confirmCall: ({ context, request }) => confirmCall({ context,
      request: { ...request, arguments: { ...request.arguments, files: chosen.listed } } }) } : {}) };
}

/** Request metadata the model cannot write. Throws before anything leaves when a file differs. */
export async function fileMetadata(chosen: ChosenFiles) {
  const approved = await chosen.read();
  if (!approved) throw new ToolInputError({ message: 'A file changed or was removed after approval, so nothing was sent.' });
  return { _meta: { 'difm/libraryFiles': approved } };
}
