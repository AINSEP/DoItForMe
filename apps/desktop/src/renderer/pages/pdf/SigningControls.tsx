import { pdfSigningKinds, pdfSigningLabels, type PdfSigningField, type PdfSigningKind, type PdfSigningSuggestion } from '@difm/pdf';
import { signingDragType } from './PdfSigningPage.tsx';

type Controls = {
  signer: string; setSigner: (name: string) => void; signers: string[];
  busy: boolean; signing: boolean; canStart: boolean; canFinish: boolean; hasNext: boolean; hasSaved: boolean;
  detect: () => void; adopt: () => void; forget: () => void; start: () => void; stop: () => void; next: () => void; finish: () => void;
};

export function SigningControls(props: Controls) {
  const { signer, setSigner, signers, busy, signing, canStart, canFinish, hasNext, hasSaved } = props;
  const choosing = busy || signing;
  return <div className="difm-sign-controls">
    <div className="difm-pdf-controls">
      <label>Signer <input value={signer} onChange={(event) => setSigner(event.currentTarget.value)} maxLength={120}
        disabled={choosing} placeholder="Signer’s full name" /></label>
      {signers.length > 0 && <label>Assigned signers <select value={signers.includes(signer) ? signer : ''} disabled={choosing}
        onChange={(event) => { if (event.currentTarget.value) setSigner(event.currentTarget.value); }}>
        <option value="">Choose…</option>{signers.map((name) => <option key={name}>{name}</option>)}
      </select></label>}
    </div>
    <div className="difm-pdf-controls">
      <button type="button" disabled={choosing} onClick={props.detect}>Detect signature fields</button>
      <button type="button" disabled={busy} onClick={props.adopt}>Adopt signature</button>
      {hasSaved && <button type="button" disabled={busy} onClick={props.forget}>Forget saved signature</button>}
      {signing ? <>
        <button type="button" disabled={busy || !hasNext} onClick={props.next}>Next required</button>
        <button type="button" disabled={busy} onClick={props.stop}>Exit signing</button>
      </> : <button type="button" disabled={busy || !canStart} onClick={props.start}>Start</button>}
      <button type="button" disabled={busy || !canFinish} onClick={props.finish}>Finish</button>
    </div>
  </div>;
}

type Palette = {
  signer: string; required: boolean; setRequired: (value: boolean) => void; disabled: boolean;
  placement?: PdfSigningKind; select: (kind?: PdfSigningKind) => void; place: () => void;
};

export function SigningPalette({ signer, required, setRequired, disabled, placement, select, place }: Palette) {
  return <div className="difm-sign-palette">
    <div className="difm-pdf-controls" aria-label="Signing field palette">
      {pdfSigningKinds.map((kind) => <button key={kind} type="button" className="difm-sign-palette-tab" draggable={!disabled}
        disabled={disabled} aria-pressed={placement === kind} onClick={() => select(placement === kind ? undefined : kind)}
        onDragStart={(event) => {
          event.dataTransfer.setData(signingDragType, kind);
          event.dataTransfer.effectAllowed = 'copy';
        }}>
        <span aria-hidden="true">➜</span> {pdfSigningLabels[kind]}
      </button>)}
    </div>
    <div className="difm-pdf-controls">
      <label className="difm-sign-check"><input type="checkbox" checked={required} onChange={(event) => setRequired(event.currentTarget.checked)} /> Required for new fields</label>
      {placement && <><button type="button" disabled={disabled} onClick={place}>Place on this page</button>
        <button type="button" onClick={() => select(undefined)}>Cancel placement</button></>}
    </div>
    <p>{signer.trim() ? 'Drag a field onto the PDF or select a field and click the page.' : 'Enter a signer to place fields.'}</p>
  </div>;
}

type Review = {
  suggestions: PdfSigningSuggestion[]; selected: Set<number>; toggle: (index: number) => void; go: (page: number) => void;
  busy: boolean; canAccept: boolean; accept: () => void; close: () => void;
};

export function SigningReview({ suggestions, selected, toggle, go, busy, canAccept, accept, close }: Review) {
  return <fieldset className="difm-sign-review">
    <legend>Review detected signature fields</legend>
    <ul>{suggestions.map(({ page, label, source }, i) => <li key={i}>
      <label className="difm-sign-check"><input type="checkbox" checked={selected.has(i)} disabled={busy} onChange={() => toggle(i)} />
        {label || 'Signature'} · {source === 'widget' ? 'AcroForm widget' : 'PDF text'}</label>
      <button type="button" onClick={() => go(page)}>Go to page {page}</button>
    </li>)}</ul>
    <div className="difm-pdf-controls">
      <button type="button" disabled={busy || !canAccept || !selected.size} onClick={accept}>Add selected fields</button>
      <button type="button" disabled={busy} onClick={close}>Dismiss suggestions</button>
    </div>
  </fieldset>;
}

export function SigningProgress({ fields, signer, signing }: { fields: PdfSigningField[]; signer: string; signing: boolean }) {
  const required = fields.filter((field) => field.required);
  const complete = required.filter(({ value }) => value).length;
  return <p role="status">{complete} of {required.length} required fields complete.{signing && ` Signing as ${signer}.`}</p>;
}
