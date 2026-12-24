export type SkillAccessCaller = { skill?: string; signal?: AbortSignal };

export const skillAccessBytes = 64 * 1024;

type SkillFileRead = { content: string } | { entries: { name: string; directory: boolean }[]; truncated: boolean };

export type SkillAccess = {
  terminalRevision: (caller: SkillAccessCaller, command: string) => string;
  terminal: (caller: SkillAccessCaller, command: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
  files: () => {
    isLocalPath: (path: string) => boolean;
    revision: (path: string, caller: SkillAccessCaller) => string;
    read: (path: string, caller: SkillAccessCaller) => Promise<SkillFileRead>;
    write: (path: string, content: string, caller: SkillAccessCaller) => Promise<{ path: string; bytes: number }>;
  };
};
