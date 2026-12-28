import { readPptx } from '@jini-ai/file-processor/read/pptx';
import type { Presentations } from '../../core/presentation-ports.js';

export const readPresentation: Presentations['read'] = (input, options) => readPptx(input, options);
