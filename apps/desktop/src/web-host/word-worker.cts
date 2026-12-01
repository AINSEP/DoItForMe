type WordExtractor = new () => { extract(data: Buffer): Promise<{ getBody(): string }> };

async function extract({ bytes }: { bytes: Uint8Array }) {
  const Extractor = require('word-extractor') as WordExtractor;
  const parsed = await new Extractor().extract(Buffer.from(bytes));
  const text = parsed.getBody();
  if (text.length > 480_000) throw new Error('Document too long.');
  return text;
}

process.once('message', (bytes: Uint8Array) => {
  void extract({ bytes }).then(
    (text) => process.send?.({ text }),
    () => process.send?.({ error: 'Could not read this Word file. Try saving a shorter copy as UTF-8 text.' }),
  );
});
