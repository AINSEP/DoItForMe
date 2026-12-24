import { registerPdfAgentCommands, registerPdfCommands } from '../../../features/documents/src/tools/pdf/host.ts';

/** Jini defines the PDF commands inside its package, so their ids are read from a registration, not from source. */
export function addPdfCommandIds({ visible, hidden }: { visible: Set<string>; hidden: Set<string> }) {
  const registry = { register: ({ info }: { info: { id: string; uiOnly?: boolean } }) => { (info.uiOnly ? hidden : visible).add(info.id); } };
  const unused = () => { throw new Error('The command inventory only registers.'); };
  const library = { entry: unused, isShared: unused };
  const ports = { registry, library, api: {}, pageReader: {}, signing: { state: unused, adopt: unused },
    importPdfs: unused, exportPdf: unused, loadAsset: unused, readPdf: unused, invokeAsUser: unused, changed: unused };
  registerPdfCommands(ports as unknown as Parameters<typeof registerPdfCommands>[0]);
  registerPdfAgentCommands({ ...ports, allowed: unused } as unknown as Parameters<typeof registerPdfAgentCommands>[0]);
}
