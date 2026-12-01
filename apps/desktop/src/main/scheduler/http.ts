export async function readBoundedJson({ url, request, maxBytes, fetch }: {
  url: string; request: RequestInit; maxBytes: number; fetch: typeof globalThis.fetch;
}): Promise<unknown> {
  const response = await fetch(url, { ...request, redirect: 'error', credentials: 'omit' });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Request failed (HTTP ${response.status}).`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode()) as unknown;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error('The response exceeded its size limit.');
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
