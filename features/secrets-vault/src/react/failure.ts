export function describeFailure(error: unknown, message: string) {
  // A cancellation must not leak either credential data or native exception text into the renderer.
  return error instanceof DOMException && error.name === 'AbortError' ? '' : message;
}
