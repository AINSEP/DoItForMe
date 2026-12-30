import { useState } from 'react';

let mounts = 0;

/**
 * Jini counts revisions from 1 in every mounted editor. The assistant may hold a revision from an editor that
 * was closed since, so each mount gets its own range and an old number never matches new content.
 */
export function useMountRevision() {
  return useState(() => ++mounts * 1_000_000)[0];
}
