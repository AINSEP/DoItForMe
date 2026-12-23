import type { PdfSigningSuggestion } from '@jini-ai/office/pdf';
import { PDF_CHANNELS } from '../../../contracts/pdf.ts';
import { PDF_SIGNING_CHANNELS } from '../../../contracts/pdf-signing.ts';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { PdfSigningService } from '@jini-ai/office/pdf/signing';
import { discardResult, emptyArgs, mountCommandRoutes, type CommandRoute } from './command-routes.ts';
import type { CheckedIpc } from './handle-ipc.ts';

export const pdfCommandRoutes = [
  [PDF_CHANNELS.open, 'pdf.open'],
  [PDF_CHANNELS.find, 'pdf.find_text'],
  [PDF_CHANNELS.view, 'pdf.set_view'],
  [PDF_CHANNELS.viewState, 'pdf.view_state'],
  [PDF_CHANNELS.startSigning, 'pdf.start_signing'],
  [PDF_CHANNELS.list, 'pdf.list', emptyArgs],
  [PDF_CHANNELS.rename, 'pdf.rename'],
  [PDF_CHANNELS.share, 'pdf.share', undefined, discardResult],
  [PDF_CHANNELS.import, 'pdf.pick'],
  [PDF_CHANNELS.read, 'pdf.readLocal'],
  [PDF_CHANNELS.preview, 'pdf.preview'],
  [PDF_CHANNELS.save, 'pdf.export'],
  [PDF_CHANNELS.loadAsset, 'pdf.viewerAsset'],
  [PDF_SIGNING_CHANNELS.state, 'pdf.signingState'],
  [PDF_SIGNING_CHANNELS.detect, 'pdf.detect_sign_fields', undefined, (value) => (value as { suggestions: PdfSigningSuggestion[] }).suggestions],
  [PDF_SIGNING_CHANNELS.update, 'pdf.signingEdit'],
  [PDF_SIGNING_CHANNELS.adopt, 'pdf.signingAdopt'],
] as const satisfies readonly CommandRoute[];

export const finishSigningRoute = [PDF_SIGNING_CHANNELS.finish, 'pdf.finish_signing'] as const;

export function mountPdfCommands(ipc: CheckedIpc, registry: DesktopRegistry, signing: Pick<PdfSigningService, 'state'>) {
  mountCommandRoutes({ ...ipc, registry, routes: [...pdfCommandRoutes, [
    ...finishSigningRoute, undefined,
    // The registry has already accepted the strict finishSigning input before this viewer-only projection.
    (_, input) => signing.state(input as { id: string }).draft,
  ]] });
}
