import { createYauzlAgentPluginArchiveReader, type YauzlPort } from '@jini-ai/agent-plugins/lifecycle/yauzl';
import yauzl from 'yauzl';

// Reject special Unix entries before the library checks directory spelling.
const primitive = yauzl as unknown as YauzlPort;
const guarded: YauzlPort = {
  async fromBufferPromise(buffer, options) {
    const zip = await primitive.fromBufferPromise(buffer, options);
    return {
      close: () => zip.close(),
      openReadStreamPromise: (entry) => zip.openReadStreamPromise(entry),
      async *eachEntry() {
        for await (const entry of zip.eachEntry()) {
          const kind = (entry.externalFileAttributes >>> 16) & 0xf000;
          if ((entry.versionMadeBy >>> 8) === 3 && ![0, 0x8000, 0x4000].includes(kind)) {
            throw new Error('ZIP links and special entries are unavailable.');
          }
          yield entry;
        }
      },
    };
  },
};

export const archiveReader = createYauzlAgentPluginArchiveReader({ yauzl: guarded });
