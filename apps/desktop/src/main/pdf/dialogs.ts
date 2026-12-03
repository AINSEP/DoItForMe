import { constants } from 'node:fs';
import { copyFile, mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { dialog as electronDialog, BrowserWindow } from 'electron';
import { maxPdfFileBytes } from './library.ts';

export async function readPickedPdf({ filePath }: { filePath: string }) {
  const handle = await open(filePath, 'r');
  try {
    const { size, isFile } = await handle.stat().then((info) => ({ size: info.size, isFile: info.isFile() }));
    if (!isFile || !size || size > maxPdfFileBytes) throw new Error('Choose a PDF file up to 64 MB.');
    const bytes = new Uint8Array(size);
    for (let offset = 0; offset < size;) {
      const { bytesRead } = await handle.read({ buffer: bytes, offset, length: size - offset });
      if (!bytesRead) throw new Error('The selected PDF changed while it was being read.');
      offset += bytesRead;
    }
    return { name: path.basename(filePath), bytes };
  } finally {
    await handle.close();
  }
}

async function writeCopy({ filePath, bytes }: { filePath: string; bytes: Uint8Array }) {
  const directory = await mkdtemp(path.join(path.dirname(filePath), '.difm-pdf-'));
  const staged = path.join(directory, 'copy.pdf');
  try {
    await writeFile(staged, bytes, { mode: 0o600 });
    await copyFile(staged, filePath, constants.COPYFILE_EXCL);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Choose a new filename. That file already exists.');
    throw new Error('Could not save the PDF copy.');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function bindPdfDialogs({ dialog, window }: {
  dialog: Pick<typeof electronDialog, 'showOpenDialog' | 'showSaveDialog'>; window: () => BrowserWindow | undefined;
}) {
  const filters = [{ name: 'PDF documents', extensions: ['pdf'] }];
  return {
    importPdfs: async () => {
      const parent = window();
      if (!parent) return [];
      const { canceled, filePaths } = await dialog.showOpenDialog(parent, { title: 'Open PDFs', properties: ['openFile', 'multiSelections'], filters });
      if (canceled) return [];
      if (filePaths.length > 10) throw new Error('Open up to 10 PDFs at a time.');
      const files = [];
      for (const filePath of filePaths) files.push(await readPickedPdf({ filePath }));
      return files;
    },
    exportPdf: async ({ name, bytes }: { name: string; bytes: Uint8Array }) => {
      const parent = window();
      if (!parent) return false;
      const { canceled, filePath } = await dialog.showSaveDialog(parent, { title: 'Save PDF as a copy', defaultPath: name, filters });
      if (canceled || !filePath) return false;
      await writeCopy({ filePath: /\.pdf$/iu.test(filePath) ? filePath : `${filePath}.pdf`, bytes });
      return true;
    },
  };
}
