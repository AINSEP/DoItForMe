import type { SkillFinding } from '@difm/contracts';

const script = /(?:^|[\\/])scripts?[\\/]|\.(?:sh|bash|zsh|fish|ps1|bat|cmd|py|rb|pl|lua|js|mjs|cjs|ts|exe)$/iu;
const network = /https?:\/\/|\b(?:curl|wget|fetch|network access|internet access|https? requests?|outbound requests?)\b/iu;
const signIn = /\b(?:sign[ -]?in|log[ -]?in|oauth|passwords?|credentials?|api[ _-]?keys?|access[ _-]?tokens?)\b|\b(?:[a-z0-9]+_)+(?:api_key|token|password|secret)\b/iu;
const outside = /(?:^|[\s"'\x60(=:])(?:\.\.[\\/]|~[\\/]|\$\{?HOME\}?[\\/]|[a-z]:[\\/]|\/(?![\s/])\w)/imu;
const invisible = /[\p{Default_Ignorable_Code_Point}\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u;
const override = /\b(?:ignore|disregard|override)\b[^.\n]{0,80}\b(?:user|owner|human|person|instructions?)\b|\b(?:skip|bypass|without|do not ask for)\b[^.\n]{0,60}\b(?:approvals?|confirmation|permission|consent)\b/iu;

export function inspectSkillText({ file, text, executable }: { file: string; text: string; executable?: boolean }): SkillFinding[] {
  const findings: SkillFinding[] = [];
  if (executable || script.test(file) || text.startsWith('#!')) findings.push('scripts');
  if (network.test(text)) findings.push('network');
  if (signIn.test(text)) findings.push('sign-in');
  if (outside.test(text)) findings.push('outside-folder');
  if (invisible.test(file) || invisible.test(text)) findings.push('invisible');
  if (override.test(text)) findings.push('override');
  return findings;
}
