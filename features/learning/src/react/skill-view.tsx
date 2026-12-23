import type { LearningEvent } from '@difm/contracts/learning';
import { fileDiff } from '@jini-ai/ui/file-diff';

const field = (markdown: string, name: string) => new RegExp(`^${name}:[ \\t]*["']?(.*?)["']?[ \\t]*$`, 'mu').exec(markdown)?.[1];

/** A skill row reads as its name and description, not as the raw file. */
export function skillTitle(event: LearningEvent) {
  const description = field(event.afterText ?? event.beforeText ?? '', 'description');
  const name = event.targetKey.replace(/^[a-z-]+:/u, '');
  return description ? `${name}: ${description}` : name;
}

/** The whole new file with every added and removed line marked. */
export function SkillDiff({ event, label }: { event: LearningEvent; label: string }) {
  const { rows } = fileDiff(event.beforeText, event.afterText);
  return <pre className="difm-learning-diff" aria-label={label}>{rows.map(({ left, right, changed }, index) => <span key={index}>
    {changed && left && <del>{'- ' + left.text.replace(/\n$/u, '') + '\n'}</del>}
    {right && (changed ? <ins>{'+ ' + right.text.replace(/\n$/u, '') + '\n'}</ins> : '  ' + right.text.replace(/\n$/u, '') + '\n')}
  </span>)}</pre>;
}
