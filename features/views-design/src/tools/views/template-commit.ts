import { CommandRefusal, defineCommand, jsonOutput, revisionBinding } from '@difm/commands';
import { redactSecrets, requireInteractiveApproval, type InteractiveApprovalCaller } from '@difm/contracts';
import { z } from 'zod';
import type { TemplateService } from '../../adapters/views/templates.ts';

const command = defineCommand<InteractiveApprovalCaller>();
const input = z.strictObject({ reviewId: z.uuid().describe('Unexpired reviewId from template.install in this chat.') });

export function templateCommit({ templates, chatForRun }: { templates: TemplateService; chatForRun: (runId: string) => string | undefined }) {
  const owner = (caller: InteractiveApprovalCaller) => {
    const { runId } = requireInteractiveApproval(caller);
    const chat = chatForRun(runId);
    if (!chat) throw new CommandRefusal('INPUT', 'Review the template in an active chat first.');
    return chat;
  };
  return command({ id: 'template.commit', input, output: jsonOutput, risk: 'local-reversible', agentNeedsPerson: true,
    example: { reviewId: '00000000-0000-4000-8000-000000000001' },
    usageNotes: 'Prepare the template with template.install. Use its reviewId from the same chat and wait for owner approval.',
    description: 'Add a reviewed plugin template to Custom after the owner approves it in app chat. Pass the reviewId returned by template.install in this chat. Creates a pinned editable page, creates the listed collections, and can enable the reviewed UI-only plugin. Returns the saved page ID, title, revision and route. Expired reviews or changes to the plugin require a new review. Examples: "Add that reviewed Project Tracker template"; "Install the template you just previewed".',
    approvalBinding: revisionBinding('1', 'template.commit', input, async ({ reviewId }, caller: InteractiveApprovalCaller) => {
      const { entry, digest } = await templates.reviewed(reviewId, owner(caller));
      return JSON.stringify([digest, entry.enabled]);
    }),
    approval: async ({ reviewId }, caller) => {
      const { entry } = await templates.reviewed(reviewId, owner(caller));
      return { title: 'Install reviewed template?', detail: redactSecrets({ input: `${entry.title} · ${entry.qualifiedId} · ${entry.version}` }),
        confirmLabel: 'Add to Custom', rows: [
          { label: 'Page', value: 'Create and pin an editable page in Custom.' },
          ...(entry.enabled ? [] : [{ label: 'Plugin', value: 'Enable ' + entry.pluginId }]),
          ...entry.collections.map(({ title, fields }) => ({ label: 'Create collection', value: redactSecrets({ input:
            title + ' — ' + fields.map((field) => field.title + ' (' + field.type + ')').join(', ') }) })),
        ] };
    },
    apply: async ({ reviewId }, caller) => {
      const view = await templates.install(reviewId, owner(caller));
      return { id: view.id, title: view.spec.title, revision: view.revision, route: '#/view-' + view.id };
    },
  });
}
