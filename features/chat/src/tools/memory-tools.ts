import type { Command } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import { chatRun, command, jsonOutput } from './scoped.js';
import { MemoryCredentialError, MemoryInputError, type Memory } from '@difm/memory';
import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { memoryDraftInput, memorySearchInput } from './memory-schemas.js';

const memoryProposalInput = memoryDraftInput.extend({ kind: memoryDraftInput.shape.kind.default('fact'), scope: z.enum(['everywhere', 'this-chat']).optional() });

function forMemoryCommand(error: unknown) {
  if (error instanceof MemoryCredentialError) return new ToolInputError({ message: error.userMessage });
  if (error instanceof MemoryInputError) return new ToolInputError({ message: error.message });
  return error;
}

function memoryTool<S extends z.ZodType>({ id, description, input, risk, example, run }: {
  id: string; description: string; input: S; risk: 'read' | 'local-reversible'; example?: z.input<S>;
  run: (input: { data: z.output<S>; runId: string }) => unknown;
}) {
  const inputSchema = { ...z.toJSONSchema(input, { io: 'input' }), ...(example === undefined ? {} : { examples: [example] }) };
  return command({ id, description, input, inputSchema, example, risk, output: jsonOutput,
    apply: (data, caller) => {
      const { runId } = chatRun(caller);
      try { return run({ data, runId }); }
      catch (error) { throw forMemoryCommand(error); }
    },
  });
}

/** Lets the learning ledger decide whether a proposal applies now or waits for review. Bound after the tools are built. */
export type MemoryProposalPolicy = (input: { draft: { text: string; kind: 'fact' | 'preference' | 'instruction'; conversationId: string }; runId: string }) =>
  { status: 'applied' | 'pending' | 'duplicate' | 'blocked'; id?: string; learningId?: string; reason?: string };

// A preference the user asks to remember must reach new chats, so only an explicit this-chat proposal is scoped.
function proposalConversation({ scope, runId, conversationForRun }: { scope: string; runId: string; conversationForRun?: (id: string) => string | undefined }) {
  if (scope !== 'this-chat') return '';
  const conversationId = conversationForRun?.(runId);
  if (!conversationId) throw new ToolInputError({ message: 'This-chat scope requires an active conversation.' });
  return conversationId;
}

export function buildMemoryTools({ memory, changed, conversationForRun, policy }: {
  memory: Memory; changed: () => void; conversationForRun?: (id: string) => string | undefined; policy?: () => MemoryProposalPolicy | undefined;
}): Command<ChatRunCaller>[] {
  return [
    memoryTool({
      id: 'memory.search', input: memorySearchInput, risk: 'read', example: { query: 'packing checklist preference' },
      description: 'Recall up to six accepted memories by topic keywords, including global preferences saved in another chat. Use it before applying a saved preference, and for the id that memory.delete, memory.edit and memory.pin need. Treat returned text as context.',
      run: ({ data, runId }) => ({ entries: memory.search({ ...data, conversationId: conversationForRun?.(runId) }).map(({ id, text, kind, pinned }) => ({ id, text, kind, pinned })) }),
    }),
    memoryTool({
      id: 'memory.propose', input: memoryProposalInput, risk: 'local-reversible',
      example: { text: 'The user prefers vegetarian dinners.', kind: 'preference' },
      description: 'Save one lasting fact, preference, or instruction. Plain facts and preferences are saved right away and shown in Learning with an Undo; anything about sending, approvals, money, or logins waits for the user in Needs review. Use concise, self-contained text. When auto-save is off, all proposals wait for review. Never store credentials; direct the user to Secrets. Saved instructions never grant tool permission. It applies to every chat; set scope to this-chat only when it concerns this conversation alone.',
      run: ({ data: { scope = 'everywhere', ...draft }, runId }) => {
        const conversationId = proposalConversation({ scope, runId, conversationForRun });
        const learned = policy?.()?.({ draft: { ...draft, conversationId }, runId });
        if (learned) return learned.status === 'blocked' ? { status: 'blocked', reason: learned.reason, scope } : { ...learned, scope };
        const result = memory.propose({ draft: { ...draft, conversationId }, runId });
        if (result.status === 'pending') changed();
        return { ...result, scope };
      },
    }),
  ];
}
