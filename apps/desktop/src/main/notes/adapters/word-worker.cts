type WordExtractor = new () => {
  extract(data: Buffer): Promise<{ getBody(): string }>;
};

async function extract({ bytes }: { bytes: Uint8Array }) {
  const Extractor = require('word-extractor') as WordExtractor;
  const parsed = await new Extractor().extract(Buffer.from(bytes));
  const text = parsed.getBody();
  if (text.length > 480_000) throw new Error('Document too long.');
  return text;
}

process.parentPort.once('message', ({ data }: { data: Uint8Array }) => {
  void extract({ bytes: data }).then(
    (text) => process.parentPort.postMessage({ text }),
    () => process.parentPort.postMessage({ error: 'Could not read this Word file. Try saving a shorter copy as UTF-8 text.' }),
  );
});
