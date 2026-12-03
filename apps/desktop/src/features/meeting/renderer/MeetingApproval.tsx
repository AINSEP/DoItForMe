import { useT } from '@jini-ai/ui';
import type { CommandUiState } from '../../../contracts/commands.ts';
import { DialogForm } from '../../../renderer/components/WorkspaceDialog.tsx';
import { RecordingDialog } from './RecordingDialog.tsx';

export function isMeetingApproval(command: string) {
  return command.startsWith('recording.') || command === 'library.transcribe' || command === 'actionItems.decide';
}

export function MeetingApproval({ proposal, error, pending, answer }: {
  proposal: CommandUiState['approvals'][number]; error: string; pending: boolean; answer: (approved: boolean) => Promise<void>;
}) {
  const t = useT();
  const preview = proposal.preview;
  return <RecordingDialog title={t(preview?.title ?? 'Approve command')} pending={pending}
    closeLabel={t('Decline')} close={() => void answer(false)}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); void answer(true); }}
      actions={<button type="submit" className="difm-button is-primary" disabled={pending}>{t(preview?.confirmLabel ?? 'Approve')}</button>}>
      <p>{t(proposal.description)}</p>
      {preview?.detail && <pre className="difm-confirm-detail">{preview.detail}</pre>}
      {error && <p role="alert">{error}</p>}
    </DialogForm>
  </RecordingDialog>;
}
