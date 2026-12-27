import { approvalTitle } from '@difm/contracts';
import type { MeetingUi } from './ports.ts';
import { RecordingDialog } from './RecordingDialog.tsx';

export function isMeetingApproval(command: string) {
  return command.startsWith('recording.') || command === 'library.transcribe' || command === 'actionItems.decide';
}

export function MeetingApproval({ proposal, error, pending, answer, ui }: {
  proposal: { description: string; preview?: { title: string; confirmLabel: string; detail: string } | null; copy?: { title: string; actionVerb: string } };
  error: string; pending: boolean; answer: (approved: boolean) => Promise<void>; ui: MeetingUi;
}) {
  const { useT, DialogForm } = ui;
  const t = useT();
  const preview = proposal.preview;
  return <RecordingDialog ui={ui} title={t(approvalTitle(proposal) ?? 'Approve command')} pending={pending}
    closeLabel={t('Decline')} close={() => void answer(false)}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); void answer(true); }}
      actions={<button type="submit" className="difm-button is-primary" disabled={pending}>{t(preview?.confirmLabel ?? proposal.copy?.actionVerb ?? 'Approve')}</button>}>
      <p>{t(proposal.description)}</p>
      {preview?.detail && <pre className="difm-confirm-detail">{preview.detail}</pre>}
      {error && <p role="alert">{error}</p>}
    </DialogForm>
  </RecordingDialog>;
}
