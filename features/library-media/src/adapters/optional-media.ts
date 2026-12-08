/** A decoder or stopped worker can have no optional result. Preserve unexpected non-error rejections. */
export function optionalMediaFailure(error: unknown): undefined {
  if (error instanceof Error) return undefined;
  throw error;
}
