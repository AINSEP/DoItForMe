export function chooseFiles({ accept = '', multiple = false }: { accept?: string; multiple?: boolean }, { doc = document } = {}): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    const finish = (files: File[]) => { input.remove(); resolve(files); };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => finish([]), { once: true });
    doc.body.append(input);
    try { input.click(); }
    catch (error) { input.remove(); reject(error); }
  });
}

export function downloadFile({ blob, name }: { blob: Blob; name: string }, { win = window } = {}) {
  const link = win.document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  win.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
