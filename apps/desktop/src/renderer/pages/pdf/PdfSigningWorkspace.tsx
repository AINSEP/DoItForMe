import type { Translate } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useState, type ReactNode } from 'react';
import type { PdfSignatureAppearance, PdfSigningField, PdfSigningKind, PdfSigningRect, PdfSigningSuggestion, PdfValue } from '@difm/pdf';
import type { PdfBridge } from '../../../contracts/pdf.ts';
import type { PdfSigningChange } from '../../../contracts/pdf-signing.ts';
import { PdfSigningPage, boundsFor } from './PdfSigningPage.tsx';
import type { PdfViewerNavigation } from './PdfViewer.tsx';
import { SignatureDialog } from './SignatureDialog.tsx';
import { ApplySigningField, EditSigningField, fieldInput } from './SigningFieldDialogs.tsx';
import { SigningControls, SigningPalette, SigningProgress, SigningReview } from './SigningControls.tsx';
import { SigningDialog } from './signing-dialog.tsx';
import { pendingForSigner, useSigningState } from './signing-state.ts';

type Popup = { kind: 'edit' | 'apply'; fieldId: string } | { kind: 'adopt'; fieldId?: string } | { kind: 'finish' | 'forget' };
type ModalProps = { close: () => void; busy: boolean; error: string; confirm: () => void; includesFormEdits: boolean };

function FinishSigning({ close, busy, error, confirm, includesFormEdits }: ModalProps) {
  const t = useT();
  return <SigningDialog title={t('Finish signing')} close={close} busy={busy}>
    <p>{t('A new PDF with flattened fields and a signing certificate will be saved to your Library. The original PDF will be kept.')}</p>
    {includesFormEdits && <p>{t('The signed copy will include your current AcroForm edits.')}</p>}
    {error && <p role="alert">{t(error)}</p>}
    <div className="difm-pdf-controls">
      <button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button>
      <button type="button" disabled={busy} onClick={confirm}>{t('Save signed copy')}</button>
    </div>
  </SigningDialog>;
}

function ForgetAppearance({ close, busy, error, confirm }: Omit<ModalProps, 'includesFormEdits'>) {
  const t = useT();
  return <SigningDialog title={t('Forget saved signature')} close={close} busy={busy}>
    <p>{t('Remove the reusable signature and initials from this DIFM profile?')}</p>
    {error && <p role="alert">{t(error)}</p>}
    <div className="difm-pdf-controls">
      <button type="button" disabled={busy} onClick={close}>{t('Cancel')}</button>
      <button type="button" disabled={busy} onClick={confirm}>{t('Forget signature')}</button>
    </div>
  </SigningDialog>;
}

function overlaps(suggestion: PdfSigningSuggestion, field: PdfSigningField) {
  if (field.kind !== 'signature' || suggestion.page !== field.page) return false;
  return field.x < suggestion.x + suggestion.width && suggestion.x < field.x + field.width
    && field.y < suggestion.y + suggestion.height && suggestion.y < field.y + field.height;
}

function useReview() {
  const [review, setReview] = useState<{ items: PdfSigningSuggestion[]; selected: Set<number> }>();
  return {
    review,
    open: (items: PdfSigningSuggestion[]) => setReview({ items, selected: new Set(items.map((_, i) => i)) }),
    close: () => setReview(undefined),
    toggle: (index: number) => setReview((current) => {
      if (!current) return;
      const selected = new Set(current.selected);
      if (selected.has(index)) selected.delete(index);
      else selected.add(index);
      return { ...current, selected };
    }),
  };
}

function usePlacement({ update, page, signer }: {
  update: ReturnType<typeof useSigningState>['update']; page: number; signer: string;
}) {
  const [placement, setPlacement] = useState<PdfSigningKind>();
  const [required, setRequired] = useState(true);
  const add = async (kind: PdfSigningKind, rect: PdfSigningRect) => {
    if (await update({ action: 'add', fields: [{ kind, ...rect, page, signer: signer.trim(), required }] })) setPlacement(undefined);
  };
  const move = (field: PdfSigningField, rect: PdfSigningRect) => update({
    action: 'edit', fieldId: field.id, field: { ...fieldInput(field), ...rect },
  });
  return { placement, setPlacement, required, setRequired, add, move };
}

type WorkspaceProps = {
  bridge: PdfBridge; id: string; initialPage?: number; values: Readonly<Record<string, PdfValue>>;
  children: (navigation: PdfViewerNavigation) => ReactNode;
};

function useSigningWorkspace({ bridge, id, values, initialPage }: Omit<WorkspaceProps, 'children'>) {
  const [enabled, setEnabled] = useState(false);
  const [page, setPage] = useState(initialPage ?? 1);
  const [signer, setSigner] = useState('');
  const [active, setActive] = useState<string>();
  const [guided, setGuided] = useState(false);
  const [popup, setPopup] = useState<Popup>();
  const [notice, setNotice] = useState('');
  const signing = useSigningState(bridge, id, enabled);
  const draft = signing.state?.draft;
  const fields = draft?.fields ?? [];
  const placement = usePlacement({ update: signing.update, page, signer });
  const review = useReview();
  const { busy, clearError } = signing;
  const open = (dialog?: Popup) => { clearError(); setPopup(dialog); };
  const next = (available = fields) => {
    const field = pendingForSigner(available, signer)[0];
    setActive(field?.id);
    if (field) setPage(field.page);
  };
  const canFinish = fields.every((field) => !field.required || field.value) && fields.some(({ value }) => value?.kind === 'mark');
  return {
    enabled, setEnabled, page, setPage, signer, setSigner, guided, setGuided, popup, open, notice, setNotice, active, setActive,
    signing, draft, fields, placement, review, busy, next, canFinish,
    finish: async () => { if (await signing.finish(values)) { open(); setGuided(false); review.close(); } },
  };
}

type Workspace = ReturnType<typeof useSigningWorkspace>;

function useAppearances({ signing, setSigner }: Workspace) {
  const [temporary, setTemporary] = useState<Record<string, PdfSignatureAppearance>>({});
  const saved = signing.state?.saved;
  const get = (name: string) => {
    if (Object.hasOwn(temporary, name)) return temporary[name];
    return saved?.name === name ? saved : undefined;
  };
  const adopt = async (appearance: PdfSignatureAppearance, remember: boolean, assigned?: string) => {
    if (assigned && assigned !== appearance.name) return false;
    if (remember && !await signing.adopt(appearance)) return false;
    setTemporary((current) => ({ ...current, [appearance.name]: appearance }));
    if (!assigned) setSigner(appearance.name);
    return true;
  };
  const forget = async () => {
    if (!await signing.adopt(null)) return false;
    if (saved) setTemporary((current) => Object.fromEntries(Object.entries(current).filter(([name]) => name !== saved.name)));
    return true;
  };
  return { get, adopt, forget, saved };
}

function openField(workspace: Workspace, field: PdfSigningField, t: Translate) {
  const { guided, signer, open, setNotice } = workspace;
  if (!guided || field.value) return open({ kind: 'edit', fieldId: field.id });
  if (field.signer !== signer.trim()) return setNotice(t('This field is assigned to {signer}. Exit signing to switch signers.', { signer: field.signer }));
  open({ kind: 'apply', fieldId: field.id });
}

function previewPage(workspace: Workspace, t: Translate): PdfViewerNavigation {
  const { page, setPage, enabled, draft, fields, signer, guided, busy, placement, active, review } = workspace;
  const canPlace = Boolean(draft && !draft.signedCopy && !guided && !busy && signer.trim());
  return {
    page, setPage,
    overlay: (number) => enabled && draft && !draft.signedCopy && <PdfSigningPage page={number}
      fields={fields.filter(({ page }) => page === number)} appearances={draft.appearances}
      suggestions={review.review?.items.filter(({ page }, i) => page === number && review.review!.selected.has(i)) ?? []}
      active={active} signing={guided} busy={busy} canPlace={canPlace} placement={placement.placement}
      add={(kind, rect) => void placement.add(kind, rect)} open={(field) => openField(workspace, field, t)}
      update={(field, rect) => void placement.move(field, rect)} />,
  };
}

type DialogProps = { workspace: Workspace; appearances: ReturnType<typeof useAppearances>; includesFormEdits: boolean };

function dialogBase(workspace: Workspace) {
  return { error: workspace.signing.error, busy: workspace.busy, close: () => workspace.open() };
}

function AdoptAppearance({ workspace, appearances, field }: Omit<DialogProps, 'includesFormEdits'> & { field?: PdfSigningField }) {
  const t = useT();
  const { open, signer, setNotice } = workspace;
  const [error, setError] = useState('');
  const name = field?.signer ?? signer.trim();
  const base = dialogBase(workspace);
  return <SignatureDialog {...base} error={base.error || error} signer={name} current={appearances.get(name)}
    save={(appearance, remember) => {
      if (field && appearance.name !== field.signer) { setError(t('Enter the assigned signer’s name, {signer}.', { signer: field.signer })); return; }
      void appearances.adopt(appearance, remember, field?.signer).then((done) => {
        if (done) {
          open(field ? { kind: 'apply', fieldId: field.id } : undefined);
          setNotice('Signature and initials adopted.');
        }
      });
    }} />;
}

function WorkspaceDialogs({ workspace, appearances, includesFormEdits }: DialogProps) {
  const t = useT();
  const { popup, open, fields, signing, next, finish } = workspace;
  if (!popup) return null;
  const base = dialogBase(workspace);
  if (popup.kind === 'finish') return <FinishSigning {...base} includesFormEdits={includesFormEdits} confirm={() => void finish()} />;
  if (popup.kind === 'forget') return <ForgetAppearance {...base} confirm={() => {
    void appearances.forget().then((done) => { if (done) open(); });
  }} />;
  const field = 'fieldId' in popup ? fields.find(({ id }) => id === popup.fieldId) : undefined;
  if (popup.kind === 'adopt') return <AdoptAppearance workspace={workspace} appearances={appearances} field={field} />;
  if (!field) return <SigningDialog title={t('Signing field')} {...base}><p>{t('This field is no longer available.')}</p><button onClick={base.close}>{t('Close')}</button></SigningDialog>;
  const change = async (change: PdfSigningChange) => {
    const draft = await signing.update(change);
    if (!draft) return;
    open();
    if (change.action === 'apply') next(draft.fields);
  };
  return popup.kind === 'edit' ? <EditSigningField {...base} field={field} change={(edit) => void change(edit)} />
    : <ApplySigningField {...base} field={field} appearance={appearances.get(field.signer)}
      apply={(edit) => void change(edit)} adopt={() => open({ kind: 'adopt', fieldId: field.id })} />;
}

function ProposalReview({ workspace }: { workspace: Workspace }) {
  const { review, signing, busy, signer, placement, setPage } = workspace;
  const items = review.review;
  if (!items) return null;
  const accept = async () => {
    const fields = items.items.filter((_, i) => items.selected.has(i)).map(({ page, x, y, width, height }) => ({
      page, x: Math.min(x, 0.99), y: Math.min(y, 0.99), width: Math.max(0.01, width), height: Math.max(0.01, height),
      kind: 'signature' as const, signer: signer.trim(), required: placement.required,
    }));
    if (await signing.update({ action: 'add', fields })) review.close();
  };
  return <SigningReview suggestions={items.items} selected={items.selected} toggle={review.toggle} busy={busy}
    canAccept={Boolean(signer.trim())} accept={() => void accept()} close={review.close} go={setPage} />;
}

function WorkspaceToolbar({ workspace, hasSaved }: { workspace: Workspace; hasSaved: boolean }) {
  const t = useT();
  const { fields, signer, setSigner, guided, setGuided, setActive, page, busy, open, canFinish, placement, signing, review, next, setNotice } = workspace;
  const trimmed = signer.trim();
  const detect = async () => {
    const suggestions = await signing.detect();
    if (!suggestions) return;
    const fresh = suggestions.filter((candidate) => !fields.some((field) => overlaps(candidate, field)));
    setNotice(fresh.length ? 'Review the proposed fields and choose which to add.' : 'No new signature fields were detected.');
    if (fresh.length) review.open(fresh);
    else review.close();
  };
  const start = () => { review.close(); placement.setPlacement(undefined); setNotice(''); setGuided(true); next(); };
  const stop = () => { setGuided(false); setActive(undefined); setNotice(''); };
  return <>
    <SigningControls signer={signer} setSigner={setSigner} signers={[...new Set(fields.map((field) => field.signer))]}
      busy={busy} signing={guided} canStart={fields.some((field) => field.signer === trimmed && !field.value)}
      hasNext={pendingForSigner(fields, signer).length > 0} canFinish={canFinish} hasSaved={hasSaved}
      detect={() => void detect()} adopt={() => open({ kind: 'adopt' })} forget={() => open({ kind: 'forget' })}
      start={start} stop={stop} next={() => next()} finish={() => open({ kind: 'finish' })} />
    {!guided && <SigningPalette signer={signer} disabled={busy || !trimmed} required={placement.required} setRequired={placement.setRequired}
      placement={placement.placement} select={placement.setPlacement}
      place={() => { if (placement.placement) void placement.add(placement.placement, boundsFor(placement.placement, 0.38, 0.46)); }} />}
    <ProposalReview workspace={workspace} />
    <SigningProgress fields={fields} signer={trimmed} signing={guided} />
    {guided && <p>{pendingForSigner(fields, signer).length ? t('Select the highlighted field to continue.') : t('No required fields remain for this signer. Page {page}.', { page })}</p>}
  </>;
}

function WorkspaceStatus({ workspace, appearances, includesFormEdits }: DialogProps) {
  const t = useT();
  const { draft, signing, notice, popup } = workspace;
  if (!draft) return signing.error ? <p role="alert">{t(signing.error)}</p> : <p role="status">{t('Loading signing draft…')}</p>;
  return <>
    {draft.signedCopy ? <p role="status">{t('Signed copy saved to Library as {name}.', { name: draft.signedCopy.name })}</p>
      : <WorkspaceToolbar workspace={workspace} hasSaved={Boolean(appearances.saved)} />}
    {!popup && signing.error && <p role="alert">{t(signing.error)}</p>}
    {notice && <p role="status">{t(notice)}</p>}
    {popup && <WorkspaceDialogs key={popup.kind} workspace={workspace} appearances={appearances} includesFormEdits={includesFormEdits} />}
  </>;
}

export function PdfSigningWorkspace({ children, ...props }: WorkspaceProps) {
  const t = useT();
  const workspace = useSigningWorkspace(props);
  const appearances = useAppearances(workspace);
  const { enabled, setEnabled, draft, busy, signing } = workspace;
  const copy = draft?.signedCopy;
  return <div className="difm-sign-workspace">
    <div className="difm-pdf-controls">
      <button type="button" disabled={busy} aria-expanded={enabled} onClick={() => setEnabled(!enabled)}>{enabled ? t('Hide signing tools') : t('Prepare signing')}</button>
      {enabled && copy && <button type="button" disabled={busy} onClick={() => {
        void signing.download(copy.id).then((saved) => { if (saved) workspace.setNotice('Signed PDF exported.'); });
      }}>{t('Download signed copy')}</button>}
    </div>
    {enabled && <WorkspaceStatus workspace={workspace} appearances={appearances} includesFormEdits={Object.keys(props.values).length > 0} />}
    {children(previewPage(workspace, t))}
  </div>;
}
