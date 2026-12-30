import { createYauzlAgentPluginArchiveReader, type YauzlPort } from '@jini-ai/agent-plugins/lifecycle/yauzl';
import { createPluginArchiveReader } from '@jini-ai/plugins/host/node/archive-reader';
import yauzl from 'yauzl';

const zip = { yauzl: yauzl as unknown as YauzlPort };

// Reject special Unix entries before the library checks directory spelling.
export const readPluginArchive = createPluginArchiveReader({
  createReader: ({ rejectSpecialUnixEntry }) => createYauzlAgentPluginArchiveReader(zip, { rejectSpecialUnixEntry }),
});

export const agentZipReader = createYauzlAgentPluginArchiveReader(zip, {
  rejectSpecialUnixEntry: () => { throw new Error('ZIP links and special entries are unavailable.'); },
});
