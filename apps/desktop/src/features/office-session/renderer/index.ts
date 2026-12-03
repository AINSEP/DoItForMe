export async function waitForLiveEditor<T>({
  read, isCurrent, expiresAt, signal,
}: {
  read: () => T | undefined; isCurrent: () => boolean; expiresAt: number; signal: AbortSignal;
}) {
  // The route is set before the editor mounts. Check both the route and the editor until it is ready.
  while (isCurrent() && !signal.aborted && Date.now() < expiresAt) {
    const snapshot = read();
    if (snapshot) return snapshot;
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }
}
