import type { SkillFinding } from '@difm/contracts';
import { noSkillFindings, skillFindingText } from '../../core/skills-i18n.ts';
import type { ExtensionUi } from '../ui.ts';

export function SkillFindings({ ui, findings }: { ui: ExtensionUi; findings?: readonly SkillFinding[] }) {
  const t = ui.useT();
  if (!findings) return null;
  if (!findings.length) return <p>{t(noSkillFindings)}</p>;
  return <ul>{findings.map((finding) => <li key={finding}>{t(skillFindingText[finding])}</li>)}</ul>;
}
