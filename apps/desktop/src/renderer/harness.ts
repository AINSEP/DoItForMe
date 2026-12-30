// Coverage, eval and timing scripts drive the built page, where renderer source files have no address.
// These are the app's own instances, so the open editors and selection are the ones on screen.
import { capturePageContext } from './composition/page-context.ts';
import { answerLiveDocument } from './live-document.ts';
import { readAssistantObject } from './shared/assistant-selection.ts';

export const difmHarness = { answerLiveDocument, capturePageContext, readAssistantObject };
