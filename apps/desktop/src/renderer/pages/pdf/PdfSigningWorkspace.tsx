import { pageEntity } from '../../../features/first-call/renderer/index.ts';
import type { Translate } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { pdfSigningLabels, type PdfSignatureAppearance, type PdfSigningField, type PdfSigningKind, type PdfSigningRect, type PdfSigningSuggestion, type PdfValue } from '@difm/pdf';
import { pdfSigningPanels, type PdfBridge, type PdfSigningPanel } from '../../../contracts/pdf.ts';
import { pdfsHash } from '../pdfs/routes.ts';
import { Glyph, IconButton } from '../../components/IconButton.tsx';
import { TabBar, TabPanel } from '../../components/SectionTabs.tsx';
import type { PdfView } from './view-state.ts';
import { selectedPdfSigner, type PdfSigningChange } from '../../../contracts/pdf-signing.ts';
import { PdfSigningPage, boundsFor } from './PdfSigningPage.tsx';
import type { PdfViewerNavigation } from './PdfViewer.tsx';
import { SignatureDialog } from './SignatureDialog.tsx';
import { ApplySigningField, EditSigningField, fieldInput } from './SigningFieldDialogs.tsx';
import { SigningPalette, SigningProgress, SigningReview } from './SigningControls.tsx';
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
      <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={confirm}>{t('Save signed copy')}</button>
    </div>
  </SigningDialog>;
}

function ForgetAppearance({ close, busy, error, confirm }: Omit<ModalProps, 'includesFormEdits'>) {
  const t = useT();
  return <SigningDialog title={t('Forget saved signature')} close={close} busy={busy}>
    <p>{t('Remove the reusable signature and initials from this DIFM profile?')}</p>
    {error && <p role="alert">{t(error)}</p>}
    <div className="difm-pdf-controls">
      <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
      <button type="button" className="difm-button is-primary" disabled={busy} onClick={confirm}>{t('Forget signature')}</button>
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

const isSignatureField = ({ kind }: Pick<PdfSigningField, 'kind'>) => kind === 'signature' || kind === 'initials';

function usePlacement({ update, page, signer }: {
  update: ReturnType<typeof useSigningState>['update']; page: number; signer: string;
}) {
  const [placement, setPlacement] = useState<PdfSigningKind>();
  const [required, setRequired] = useState(true);
  const add = async (kind: PdfSigningKind, rect: PdfSigningRect, targetPage = page) => {
    if (await update({ action: 'add', fields: [{ kind, ...rect, page: targetPage, signer: signer.trim(), required }] })) setPlacement(undefined);
  };
  const move = (field: PdfSigningField, rect: PdfSigningRect) => update({
    action: 'edit', fieldId: field.id, field: { ...fieldInput(field), ...rect },
  });
  return { placement, setPlacement, required, setRequired, add, move };
}

type WorkspaceProps = {
  bridge: PdfBridge; id: string; values: Readonly<Record<string, PdfValue>>; view: PdfView; form: ReactNode;
  children: (navigation: PdfViewerNavigation) => ReactNode;
};

function useSigningWorkspace({ bridge, id, values, view }: Omit<WorkspaceProps, 'children' | 'form'>) {
  const [popup, setPopup] = useState<Popup>();
  const [notice, setNotice] = useState('');
  const signing = useSigningState(bridge, id, true);
  const draft = signing.state?.draft;
  const fields = draft?.fields ?? [];
  const signers = [...new Set(fields.map((field) => field.signer).filter(Boolean))];
  const signer = selectedPdfSigner(draft);
  const { page, guided, focusedFieldId: active } = view.state;
  const changeView = view.change;
  const setPage = (page: number) => view.change({ page });
  const placement = usePlacement({ update: signing.update, page, signer });
  const review = useReview();
  const { busy, clearError } = signing;
  const open = (dialog?: Popup) => { clearError(); setPopup(dialog); };
  const pending = pendingForSigner(fields, signer);
  const firstId = pending[0]?.id;
  useEffect(() => {
    if (guided && firstId) changeView({ focusedFieldId: firstId });
  }, [changeView, guided, firstId]);
  const next = () => {
    const field = pending[(pending.findIndex(({ id }) => id === active) + 1) % pending.length];
    if (field) changeView({ focusedFieldId: field.id });
  };
  const canFinish = fields.every((field) => !field.required || field.value) && fields.some(({ value }) => value?.kind === 'mark');
  const setSigner = (name: string) => signing.update({ action: 'signer', signer: name.trim() || null });
  return {
    page, setPage, signer, signers, setSigner, guided, popup, open, notice, setNotice, active,
    id, signing, draft, fields, placement, review, busy, next, canFinish, pending, view,
    finish: async () => {
      if (!await signing.finish(values)) return;
      open();
      view.change({ guided: false, panel: 'sign', focusedFieldId: null });
      review.close();
    },
  };
}

type Workspace = ReturnType<typeof useSigningWorkspace>;

function useAppearances({ signer, signing, setSigner }: Workspace) {
  const [temporary, setTemporary] = useState<Record<string, PdfSignatureAppearance>>({});
  const saved = signing.state?.saved ?? undefined;
  const get = (name: string) => {
    if (Object.hasOwn(temporary, name)) return temporary[name];
    return !name || saved?.name === name ? saved : undefined;
  };
  const adopt = async (appearance: PdfSignatureAppearance, remember: boolean, assigned?: string) => {
    if (assigned && assigned !== appearance.name) return false;
    if (remember && !await signing.adopt(appearance)) return false;
    if (!assigned && appearance.name !== signer && !await setSigner(appearance.name)) return false;
    setTemporary((current) => ({ ...current, [appearance.name]: appearance }));
    return true;
  };
  const forget = async () => {
    if (!await signing.adopt(null)) return false;
    if (saved) setTemporary((current) => Object.fromEntries(Object.entries(current).filter(([name]) => name !== saved.name)));
    return true;
  };
  return { get, adopt, forget, saved };
}

function openField(workspace: Workspace, field: PdfSigningField) {
  workspace.view.change({ focusedFieldId: field.id });
  workspace.open({ kind: field.value ? 'edit' : 'apply', fieldId: field.id });
}

function selectedField({ popup, active }: Pick<Workspace, 'popup' | 'active'>) {
  return popup && 'fieldId' in popup ? popup.fieldId : active;
}

function previewPage(workspace: Workspace, t: Translate): PdfViewerNavigation {
  const { draft, fields, signer, guided, busy, placement, active, review } = workspace;
  const canPlace = Boolean(draft && !draft.signedCopy && !guided && !busy);
  const sign = () => {
    if (placement.placement) return placement.setPlacement(undefined);
    const field = fields.find((field) => !field.value && isSignatureField(field) && (!signer || !field.signer || field.signer === signer));
    if (field) {
      workspace.view.change({ page: field.page, focusedFieldId: field.id });
      workspace.open({ kind: 'apply', fieldId: field.id });
    } else {
      workspace.view.change({ panel: 'fields', guided: false, focusedFieldId: null });
      placement.setPlacement('signature');
    }
  };
  return {
    revision: draft?.revision,
    signingTools: draft && !draft.signedCopy && <>
      <button type="button" className="difm-button is-primary difm-sign-trigger" disabled={busy} onClick={sign}
        aria-pressed={placement.placement === 'signature'}>
        <Glyph name="quill-pen-line" size={16} />{t(placement.placement ? 'Cancel placement' : 'Sign')}
      </button>
      {workspace.canFinish && <button type="button" className="difm-button difm-sign-trigger difm-sign-finish-compact" disabled={busy}
        onClick={() => workspace.open({ kind: 'finish' })}>
        <Glyph name="check-line" size={16} />{t('Finish signing')}
      </button>}
      {placement.placement && <p className="difm-sign-place-help" role="status">{t('Click the page to place the field.')}</p>}
    </>,
    overlay: (number) => draft && !draft.signedCopy && <PdfSigningPage page={number} target={{ id: workspace.id, revision: draft.revision }}
      fields={fields.filter(({ page }) => page === number)} appearances={draft.appearances}
      suggestions={review.review?.items.filter(({ page }, i) => page === number && review.review!.selected.has(i)) ?? []}
      active={active ?? undefined} selected={selectedField(workspace) ?? undefined} busy={busy} canPlace={canPlace} signer={signer} placement={placement.placement}
      add={(kind, rect) => void placement.add(kind, rect, number)} open={(field) => openField(workspace, field)}
      edit={(field) => workspace.open({ kind: 'edit', fieldId: field.id })}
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
  const name = field?.signer || signer.trim();
  const base = dialogBase(workspace);
  const save = async (appearance: PdfSignatureAppearance, remember: boolean) => {
    if (field?.signer && appearance.name.normalize('NFC') !== field.signer.normalize('NFC')) {
      setError(t('Enter the assigned signer’s name, {signer}.', { signer: field.signer }));
      return;
    }
    if (field) {
      if (!await workspace.signing.update({ action: 'apply', fieldId: field.id, appearance })) return;
      open();
      if (remember && !await workspace.signing.adopt(appearance)) return;
      setNotice('Signature applied.');
    } else if (await appearances.adopt(appearance, remember)) {
      open();
      setNotice('Signature and initials adopted.');
    }
  };
  return <SignatureDialog {...base} close={base.close} error={base.error || error} signer={name} current={appearances.get(name)}
    fieldKind={field?.kind} save={(appearance, remember) => void save(appearance, remember)} />;
}

const needsAppearance = (field: PdfSigningField, appearance?: PdfSignatureAppearance) => isSignatureField(field) && !appearance;

function WorkspaceDialogs({ workspace, appearances, includesFormEdits }: DialogProps) {
  const t = useT();
  const { popup, open, fields, signing, finish } = workspace;
  if (!popup) return null;
  const base = dialogBase(workspace);
  if (popup.kind === 'finish') return <FinishSigning {...base} includesFormEdits={includesFormEdits} confirm={() => void finish()} />;
  if (popup.kind === 'forget') return <ForgetAppearance {...base} confirm={() => {
    void appearances.forget().then((done) => { if (done) open(); });
  }} />;
  const fieldId = 'fieldId' in popup ? popup.fieldId : undefined;
  const field = fields.find(({ id }) => id === fieldId);
  if (popup.kind === 'adopt') return <AdoptAppearance workspace={workspace} appearances={appearances} field={field} />;
  if (!field) return <SigningDialog title={t('Signing field')} {...base} close={base.close}><p>{t('This field is no longer available.')}</p><button onClick={base.close}>{t('Close')}</button></SigningDialog>;
  const change = async (change: PdfSigningChange) => {
    const draft = await signing.update(change);
    if (!draft) return;
    open();
  };
  const appearance = appearances.get(field.signer);
  if (popup.kind === 'apply' && needsAppearance(field, appearance)) return <AdoptAppearance workspace={workspace} appearances={appearances} field={field} />;
  return popup.kind === 'edit' ? <EditSigningField {...base} field={field} change={(edit) => void change(edit)} />
    : <ApplySigningField {...base} field={field} appearance={appearance}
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
    canAccept accept={() => void accept()} close={review.close} go={setPage} />;
}

function FieldsPanel({ workspace, form }: { workspace: Workspace; form: ReactNode }) {
  const t = useT();
  const { fields, signer, guided, page, busy, placement, signing, review, setNotice, setPage, draft, id } = workspace;
  const detect = async () => {
    const suggestions = await signing.detect();
    if (!suggestions) return;
    const fresh = suggestions.filter((candidate) => !fields.some((field) => overlaps(candidate, field)));
    setNotice(fresh.length ? '' : 'No new signature fields were detected.');
    if (fresh.length) review.open(fresh);
    else review.close();
  };
  const pageFields = fields.filter((field) => field.page === page);
  return <>
    {!guided && <>
      <SigningPalette signer={signer} disabled={busy} required={placement.required} setRequired={placement.setRequired}
        placement={placement.placement} select={placement.setPlacement} detect={() => void detect()} detectingDisabled={busy} firstField={!fields.length}
        place={() => { if (placement.placement) void placement.add(placement.placement, boundsFor(placement.placement, 0.38, 0.46)); }} />
      <ProposalReview workspace={workspace} />
    </>}
    {pageFields.length > 0 && <ul className="difm-sign-field-list" aria-label={t('Fields on this page')}>
      {pageFields.map((field) => <li key={field.id} {...(draft && pageEntity({ kind: 'pdf-field', id: field.id, parentId: id,
        page: field.page, revision: draft.revision }, field.id === selectedField(workspace)))}>
        <button type="button" className="difm-sign-field-link" disabled={busy} onClick={() => {
          setPage(field.page);
          openField(workspace, field);
        }}>
          <span><strong>{t(pdfSigningLabels[field.kind])}</strong><small>{field.signer || t('You')}</small></span>
          <Glyph name={field.value ? 'checkbox-circle-line' : 'arrow-right-s-line'} size={16} />
        </button>
        {!field.value && <IconButton label={t('Field settings')} icon="settings-3-line" disabled={busy}
          onClick={() => workspace.open({ kind: 'edit', fieldId: field.id })} />}
      </li>)}
    </ul>}
    {form}
  </>;
}

function SignersPanel({ workspace }: { workspace: Workspace }) {
  const t = useT();
  const { busy, signer, signers, setSigner } = workspace;
  const [name, setName] = useState(signer);
  return <>
    <form className="difm-sign-signer" onSubmit={(event) => { event.preventDefault(); void setSigner(name); }}>
      <label>{t('Signer')}<input value={name} onChange={(event) => setName(event.currentTarget.value)}
        maxLength={120} disabled={busy} placeholder={t('Signer’s full name')} /></label>
      <button type="submit" className="difm-button" disabled={busy || name.trim() === signer}>{t('Set signer')}</button>
    </form>
    {signers.length > 0 && <label className="difm-sign-signer">{t('Assigned signers')}
      <select value={signers.includes(signer) ? signer : ''} disabled={busy} onChange={(event) => void setSigner(event.currentTarget.value)}>
        <option value="" disabled>{t('Choose…')}</option>{signers.map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>}
  </>;
}

function SignPanel({ workspace, hasSaved }: { workspace: Workspace; hasSaved: boolean }) {
  const t = useT();
  const { busy, guided, pending, next, open, signer, view } = workspace;
  return <>
    <div className="difm-sign-row">
      {signer && <p className="difm-sign-badge">{t('Signing as {signer}', { signer })}</p>}
      <IconButton label={t('Adopt signature')} icon="quill-pen-line" disabled={busy} onClick={() => open({ kind: 'adopt' })} />
      {hasSaved && <IconButton label={t('Forget saved signature')} icon="delete-bin-line" disabled={busy} onClick={() => open({ kind: 'forget' })} />}
    </div>
    {guided && <div className="difm-sign-row">
      {pending.length > 0
        ? <button type="button" className="difm-button" disabled={busy} onClick={next}>
          <Glyph name="arrow-right-line" size={16} />{t('Next signing field')}
        </button>
        : <p className="difm-sign-hint">{t('No pending fields for this signer.')}</p>}
      <IconButton label={t('Exit signing')} icon="logout-box-r-line" disabled={busy} onClick={() => view.change({ guided: false, panel: 'fields', focusedFieldId: null })} />
    </div>}
  </>;
}

const panelLabels: Record<PdfSigningPanel, string> = { fields: 'Fields', signers: 'Signers', sign: 'Sign' };
const signingTabs = pdfSigningPanels.map((id) => ({ id, label: panelLabels[id] }));

function PanelContent({ workspace, appearances, form }: Omit<DialogProps, 'includesFormEdits'> & { form: ReactNode }) {
  const t = useT();
  const { draft, signing, busy } = workspace;
  if (!draft) return signing.error ? null : <p role="status">{t('Loading signing draft…')}</p>;
  if (draft.signedCopy) {
    const copy = draft.signedCopy;
    return <>
      <p className="difm-sign-hint" role="status">{t('Signed copy saved to Library as {name}.', { name: copy.name })}</p>
      <div className="difm-sign-row">
        <a className="difm-button is-primary" href={pdfsHash(copy.id)}><Glyph name="file-pdf-2-line" size={16} />{t('Open the signed copy')}</a>
        <IconButton label={t('Download signed copy')} icon="download-2-line" disabled={busy} onClick={() => {
          void signing.download(copy.id).then((saved) => { if (saved) workspace.setNotice('Signed PDF exported.'); });
        }} />
      </div>
    </>;
  }
  switch (workspace.view.state.panel) {
    case 'fields': return <FieldsPanel workspace={workspace} form={form} />;
    case 'signers': return <SignersPanel key={workspace.signer} workspace={workspace} />;
    case 'sign': return <SignPanel workspace={workspace} hasSaved={Boolean(appearances.saved)} />;
  }
}

function PanelFooter({ workspace }: { workspace: Workspace }) {
  const t = useT();
  const { fields, guided, pending, busy, canFinish, view, open, review, placement } = workspace;
  const start = () => { review.close(); placement.setPlacement(undefined); workspace.setNotice(''); view.start(); };
  const finishing = guided || canFinish;
  return <footer className="difm-sign-footer">
    <SigningProgress fields={fields} />
    {(canFinish || pending.length > 1 || guided) && <button type="button" className="difm-button is-primary" data-finish={canFinish} onClick={canFinish ? () => open({ kind: 'finish' }) : start}
      disabled={busy || (finishing ? !canFinish : !pending.length)}>
      <Glyph name={finishing ? 'check-line' : 'quill-pen-line'} size={16} />
      {t(finishing ? 'Finish signing' : 'Start signing')}
    </button>}
  </footer>;
}

function SigningPanel({ workspace, appearances, includesFormEdits, form }: DialogProps & { form: ReactNode }) {
  const t = useT();
  const group = useId();
  const { draft, signing, notice, popup, view } = workspace;
  const panel = view.state.panel;
  const signed = Boolean(draft?.signedCopy);
  const content = <>
    <PanelContent workspace={workspace} appearances={appearances} form={form} />
    {!popup && signing.error && <p className="difm-sign-message" role="alert">{t(signing.error)}</p>}
    {notice && <p className="difm-sign-message" role="status">{t(notice)}</p>}
  </>;
  return <aside className="difm-sign-panel" aria-label={t('Signing tools')} data-signed={signed}>
    {!signed && <TabBar group={group} label={t("Signing tools")} tabs={signingTabs} active={panel}
      select={(id) => {
        const selected = pdfSigningPanels.find((tab) => tab === id);
        if (selected) view.change({ panel: selected });
      }} />}
    {signed ? <div className="difm-tab-panel">{content}</div> : <TabPanel group={group} active={panel}>{content}</TabPanel>}
    {draft && !draft.signedCopy && <PanelFooter workspace={workspace} />}
    {popup && <WorkspaceDialogs key={popup.kind} workspace={workspace} appearances={appearances} includesFormEdits={includesFormEdits} />}
  </aside>;
}

export function PdfSigningWorkspace({ children, form, ...props }: WorkspaceProps) {
  const t = useT();
  const workspace = useSigningWorkspace(props);
  const appearances = useAppearances(workspace);
  return <div className="difm-sign-workspace" onKeyDown={(event) => {
    if (event.key !== 'Escape' || !workspace.placement.placement) return;
    event.stopPropagation();
    workspace.placement.setPlacement(undefined);
  }}>
    {children(previewPage(workspace, t))}
    <SigningPanel workspace={workspace} appearances={appearances} includesFormEdits={Object.keys(props.values).length > 0} form={form} />
  </div>;
}
