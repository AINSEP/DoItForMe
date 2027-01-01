import type { DocumentsUi } from '../ports.js';
import { useEffect, useRef, useState } from 'react';
import type SignaturePad from 'signature_pad';
import type { PdfSignatureImage } from '@jini-ai/office/pdf';
import { maxSignatureImageLength } from '@jini-ai/office/pdf';
import { operationError } from '@difm/contracts';

function png(canvas: HTMLCanvasElement): PdfSignatureImage {
  const data = canvas.toDataURL('image/png').split(',')[1]!;
  if (data.length > maxSignatureImageLength) throw new Error('Choose an image with a simple background or lower resolution.');
  return { kind: 'image', png: data };
}

export function typedInitialsImage(ui: DocumentsUi, initials: string) {
  const { signatureInitialsFont, signatureInk } = ui;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 96;
  const context = canvas.getContext('2d')!;
  context.font = signatureInitialsFont;
  context.fillStyle = signatureInk;
  context.fillText(initials, 8, 72, 620);
  return croppedInk(canvas) ?? png(canvas);
}

export function pngUrl(image: PdfSignatureImage) {
  return 'data:image/png;base64,' + image.png;
}

function alphaBounds(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? undefined : { left, top, width: right - left + 1, height: bottom - top + 1 };
}

function croppedInk(canvas: HTMLCanvasElement) {
  const bounds = alphaBounds(canvas);
  if (!bounds) return;
  const crop = document.createElement('canvas');
  crop.width = bounds.width + 8;
  crop.height = bounds.height + 8;
  crop.getContext('2d')!.drawImage(canvas, bounds.left, bounds.top, bounds.width, bounds.height, 4, 4, bounds.width, bounds.height);
  return png(crop);
}

function scaleInk(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width && height) canvas.getContext('2d')?.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
}

function useSignatureInk(ink: string, change: (image?: PdfSignatureImage) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<SignaturePad>(null);
  const update = useRef(change);
  update.current = change;
  const [error, setError] = useState('');
  const [stroke, setStroke] = useState(false);
  useEffect(() => {
    let mounted = true;
    const surface = canvas.current;
    if (!surface) return;
    const begin = () => { scaleInk(surface); setStroke(true); setError(''); };
    const end = () => {
      try { update.current(croppedInk(surface)); }
      catch (error) { update.current(); setError(operationError({ error, fallback: 'Could not add the signature.' })); }
    };
    void import('signature_pad').then(({ default: Draw }) => {
      if (!mounted) return;
      // Equal widths preserve uniform ink whether the pointer provides pressure or only position.
      const surfacePad = new Draw(surface, { penColor: ink, minWidth: 1.25, maxWidth: 1.25, minDistance: 1, throttle: 0 });
      pad.current = surfacePad;
      surfacePad.addEventListener('beginStroke', begin);
      surfacePad.addEventListener('endStroke', end);
    }).catch((error: unknown) => {
      if (mounted) setError(operationError({ error, fallback: 'Could not open the signature pad.' }));
    });
    return () => {
      mounted = false;
      pad.current?.removeEventListener('beginStroke', begin);
      pad.current?.removeEventListener('endStroke', end);
      pad.current?.off();
      pad.current = null;
    };
  }, [ink]);
  const clear = () => {
    pad.current?.clear();
    setError('');
    change();
  };
  return { canvas, stroke, error, clear };
}

export function SigningPad({ ui, label, saved, change, useSignatureInkHook = useSignatureInk }: {
  label: string; saved?: PdfSignatureImage; change: (image?: PdfSignatureImage) => void;
  ui: DocumentsUi; useSignatureInkHook?: typeof useSignatureInk;
}) {
  const t = ui.useT();
  const { canvas, stroke, error, clear } = useSignatureInkHook(ui.signatureInk, change);
  return <fieldset className="difm-sign-art">
    <legend>{label}</legend>
    <canvas ref={canvas} width={640} height={168} aria-label={label} />
    <button type="button" onClick={clear}>{t('Clear')} {label.toLowerCase()}</button>
    {saved && !stroke && <img src={pngUrl(saved)} alt={label + t(' preview')} />}
    {error && <p role="alert">{t(error)}</p>}
  </fieldset>;
}

async function normalizeImage(file: File) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Choose a PNG or JPEG image up to 5 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 900 / bitmap.width, 300 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (!alphaBounds(canvas)) throw new Error('Choose an image containing a visible mark.');
    return png(canvas);
  } finally { bitmap.close(); }
}

export function SigningUpload({ ui, label, image, change, pending }: {
  label: string; image?: PdfSignatureImage; change: (image?: PdfSignatureImage) => void; pending: (pending: boolean) => void;
} & { ui: DocumentsUi }) {
  const { useT } = ui;
  const t = useT();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const choose = async (file: File) => {
    setError('');
    change();
    setBusy(true);
    pending(true);
    try { change(await normalizeImage(file)); }
    catch (error) { setError(operationError({ error, fallback: 'Could not open the image.' })); }
    finally { setBusy(false); pending(false); }
  };
  return <div className="difm-sign-art">
    <label>{label} <input aria-label={label} type="file" accept="image/png,image/jpeg" disabled={busy}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        if (file) void choose(file);
      }} /></label>
    {image && <img src={pngUrl(image)} alt={label + t(' preview')} />}
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}
