import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import { pdfSignatureFonts, type PdfSignatureAppearance, type PdfSignatureFont, type PdfSignatureImage } from '@difm/pdf';
import { SigningDialog } from './signing-dialog.tsx';
import { pngUrl, SigningPad, SigningUpload } from './signing-images.tsx';

const methodLabels = { type: 'Type', draw: 'Draw', upload: 'Upload' } as const;
const methods = ['type', 'draw', 'upload'] as const;
type Method = typeof methods[number];

export function SignaturePreview({ appearance, initials }: { appearance: PdfSignatureAppearance; initials: boolean }) {
  const t = useT();
  if (appearance.kind === 'type') return <span className="difm-sign-script" style={{ fontFamily: `"${appearance.font}", cursive` }}>
    {initials ? appearance.initials : appearance.name}
  </span>;
  return <img className="difm-sign-preview" src={pngUrl(initials ? appearance.initials : appearance.signature)} alt={initials ? t('Adopted initials') : t('Adopted signature')} />;
}

type Images = { signature?: PdfSignatureImage; initials?: PdfSignatureImage };

function SignatureImages({ method, images, change, pending }: {
  method: 'draw' | 'upload'; images: Images; change: (key: keyof Images, value?: PdfSignatureImage) => void;
  pending: (key: keyof Images, value: boolean) => void;
}) {
  return <div className="difm-sign-images">
    {(['signature', 'initials'] as const).map((key) => {
      const label = key === 'signature' ? 'Signature' : 'Initials';
      return method === 'draw'
        ? <SigningPad key={key} label={label} saved={images[key]} change={(value) => change(key, value)} />
        : <SigningUpload key={key} label={label} image={images[key]} change={(value) => change(key, value)}
          pending={(value) => pending(key, value)} />;
    })}
  </div>;
}

function defaultInitials(name: string) {
  return name.trim().split(/\s+/u).map((word) => Array.from(word)[0]).join('').slice(0, 20);
}

function TypeSignature({ name, initials, setInitials, font, setFont }: {
  name: string; initials: string; setInitials: (value: string) => void; font: PdfSignatureFont; setFont: (value: PdfSignatureFont) => void;
}) {
  const t = useT();
  return <>
    <label>{t('Initials')} <input required maxLength={20} value={initials} onChange={(event) => setInitials(event.currentTarget.value)} /></label>
    <fieldset className="difm-sign-fonts">
      <legend>{t('Signature style')}</legend>
      {pdfSignatureFonts.map((option) => <label key={option}>
        <input type="radio" name="signature-style" value={option} checked={font === option} onChange={() => setFont(option)} />
        <span>{option}</span>
        <SignaturePreview appearance={{ kind: 'type', font: option, name: name || 'Your signature', initials }} initials={false} />
        <SignaturePreview appearance={{ kind: 'type', font: option, name, initials }} initials />
      </label>)}
    </fieldset>
  </>;
}

function useSignatureImages(current?: PdfSignatureAppearance) {
  const [images, setImages] = useState<Images>(current && current.kind !== 'type' ? current : {});
  const [loading, setLoading] = useState<Partial<Record<keyof Images, boolean>>>({});
  return {
    images, loading: Object.values(loading).some(Boolean),
    reset: () => setImages({}),
    changeImage: (key: keyof Images, value?: PdfSignatureImage) => setImages((old) => ({ ...old, [key]: value })),
    pending: (key: keyof Images, value: boolean) => setLoading((old) => ({ ...old, [key]: value })),
  };
}

function selectedAppearance({ name, method, font, initials, images }: {
  name: string; method: Method; font: PdfSignatureFont; initials: string; images: Images;
}): PdfSignatureAppearance | undefined {
  if (method === 'type') return { name: name.trim(), kind: 'type', initials: initials.trim(), font };
  if (images.signature && images.initials) return { name: name.trim(), kind: method, signature: images.signature, initials: images.initials };
}

function useTypedAppearance(name: string, current?: PdfSignatureAppearance) {
  const existing = current?.kind === 'type' ? current : undefined;
  const [initials, setInitials] = useState<string>();
  const [font, setFont] = useState<PdfSignatureFont>(existing?.font ?? pdfSignatureFonts[0]);
  const typedInitials = initials ?? (existing?.name === name ? existing.initials : defaultInitials(name));
  return { typedInitials, setInitials, font, setFont };
}

function useAdoption(signer: string, current?: PdfSignatureAppearance) {
  const [name, setName] = useState(current?.name ?? signer);
  const [method, setMethod] = useState<Method>(current?.kind ?? 'type');
  const drawing = useSignatureImages(current);
  const typed = useTypedAppearance(name, current);
  const appearance = selectedAppearance({ name, method, font: typed.font, initials: typed.typedInitials, images: drawing.images });
  return {
    ...drawing, ...typed, name, setName, method, appearance,
    select: (next: Method) => { if (next !== method) { setMethod(next); drawing.reset(); } },
  };
}

export function SignatureDialog({ signer, current, save, close, busy, error }: {
  signer: string; current?: PdfSignatureAppearance; save: (appearance: PdfSignatureAppearance, remember: boolean) => void;
  close: () => void; busy: boolean; error: string;
}) {
  const t = useT();
  const adoption = useAdoption(signer, current);
  const [remember, setRemember] = useState(true);
  const { appearance, name, method, loading } = adoption;
  return <SigningDialog title={t('Adopt signature and initials')} close={close} busy={busy}>
    <form className="difm-sign-form" onSubmit={(event) => {
      event.preventDefault();
      if (appearance && !busy && !loading) save(appearance, remember);
    }}>
      <label>{t('Full name')} <input required maxLength={120} value={name} disabled={busy}
        onChange={(event) => adoption.setName(event.currentTarget.value)} /></label>
      <div className="difm-pdf-controls" aria-label={t('Signature method')}>
        {methods.map((option) => <button key={option} type="button" className="difm-button" aria-pressed={method === option}
          disabled={busy || loading} onClick={() => adoption.select(option)}>{t(methodLabels[option])}</button>)}
      </div>
      {method === 'type'
        ? <TypeSignature name={name} initials={adoption.typedInitials} setInitials={adoption.setInitials} font={adoption.font} setFont={adoption.setFont} />
        : <SignatureImages key={method} method={method} images={adoption.images} change={adoption.changeImage} pending={adoption.pending} />}
      <label className="difm-sign-check"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.currentTarget.checked)} />
        {t('Save as my reusable appearance in this DIFM profile')}</label>
      {error && <p role="alert">{t(error)}</p>}
      <div className="difm-pdf-controls">
        <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
        <button className="difm-button is-primary" disabled={busy || loading || !appearance?.name || (appearance.kind === 'type' && !appearance.initials)}>{t('Adopt')}</button>
      </div>
    </form>
  </SigningDialog>;
}
