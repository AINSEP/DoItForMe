import { learnedSkillFile, learnedPluginId } from '../../core/learned-skills.ts';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createNodeAtomicFilesystem, writeFileAtomic } from '@jini-ai/platform/fs';



function skillDirectory(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 80) || 'skill';
}

export function bindSkillFiles({ userData }: { userData: string }) {
  const root = path.join(userData, 'agent-plugins', learnedPluginId, 'versions');
  const fs = createNodeAtomicFilesystem({});
  const fileFor = (id: string, name: string) => path.join(root, id, learnedSkillFile(skillDirectory(name)));
  return {
    read: ({ id, name }: { id: string; name: string }) => readFileSync(fileFor(id, name), 'utf8'),
    write: ({ id, name, content }: { id: string; name: string; content: string }) => {
      const filePath = fileFor(id, name);
      mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
      writeFileAtomic({ filePath, content, fs }, { mode: 0o600, refuseSymlink: true });
    },
  };
}
