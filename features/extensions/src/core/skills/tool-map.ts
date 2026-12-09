import type { SkillCapability } from '@difm/contracts';

type ToolMapping = { names: readonly string[]; target: string; capability?: SkillCapability };

export const skillToolMap: readonly ToolMapping[] = [
  { names: ['terminal', 'process', 'execute_code'], target: 'skill.terminal', capability: 'terminal' },
  { names: ['read_file', 'search_files', 'list_files'], target: 'skill.fileRead', capability: 'files' },
  { names: ['write_file', 'patch', 'apply_patch'], target: 'skill.fileWrite', capability: 'files' },
  { names: ['web_search'], target: 'plugin.callRead (Web Search)' },
  { names: ['web_extract', 'browser', 'browser_exec', 'browser_navigate'], target: 'web.fetch (public text only)' },
  { names: ['vision', 'vision_analyze'], target: 'the chat engine’s approved image attachments' },
  { names: ['memory', 'memory_search'], target: 'memory.search and memory.propose' },
  { names: ['cronjob'], target: 'schedule.list, schedule.propose and schedule.setPaused' },
  { names: ['send_message'], target: 'messaging.send' },
  { names: ['skill_view'], target: 'plugin.readFile' },
  { names: ['delegate_task'], target: 'the current chat (no delegated agent)' },
];

function expression(name: string) {
  return new RegExp('`' + name + '`|\\b' + name + '\\b(?=\\s*\\(|\\s+tool\\b)', 'gu');
}

export function translateSkill(body: string) {
  const capabilities = new Set<SkillCapability>();
  const used = new Map<string, string>();
  const translated = body.split(/(^ {0,3}(?:`{3,}|~{3,}).*$)/mu).reduce((state, part, index) => {
    if (index % 2) {
      const marker = part.trimStart().at(0);
      return { text: state.text + part, fence: state.fence === marker ? undefined : state.fence ?? marker };
    }
    if (state.fence) return { ...state, text: state.text + part };
    let prose = part;
    for (const { names, target, capability } of skillToolMap) {
      for (const name of names) {
        prose = prose.replace(expression(name), () => {
          if (capability) capabilities.add(capability);
          used.set(name, target);
          return `\`${target}\``;
        });
      }
    }
    return { ...state, text: state.text + prose };
  }, { text: '', fence: undefined as string | undefined });
  const notes = [...used].map(([name, target]) => `- \`${name}\` maps to ${target}.`);
  const preface = notes.length ? ['## Do It For Me tools', '', 'Look up command schemas with search_tools and describe_tool, then follow the returned call instructions. Fenced examples retain upstream syntax. Use only tools available in this chat.', '', ...notes, ''].join('\n') + '\n' : '';
  return { body: preface + translated.text, capabilities: [...capabilities] };
}
