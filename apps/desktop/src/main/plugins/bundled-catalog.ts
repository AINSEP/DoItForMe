import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Upstream package exports are selected by the app's curated catalog, not by user input. */
export function resolveBundledUpstream(id: string) {
  return path.dirname(fileURLToPath(import.meta.resolve(`@jini-ai/agent-plugins/${id}`)));
}
