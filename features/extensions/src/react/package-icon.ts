import type { InstalledPackage } from '@difm/contracts';

/** Icons for the plugins that ship with the app. Kept here because a manifest edit would change each package's digest. */
const bundledIcons: Readonly<Record<string, string>> = {
  'action-items': 'list-check-3', ainsep: 'chrome-line', antigravity: 'code-box-line', 'apply-to-jobs': 'briefcase-line',
  'browser-speech': 'voiceprint-line', 'browser-tab': 'window-line', calendly: 'calendar-schedule-line', 'charts-echarts': 'bar-chart-line',
  'charts-recharts': 'line-chart-line', codex: 'terminal-box-line', composio: 'links-line', 'computer-and-browser': 'computer-line',
  'computer-use': 'mac-line', 'deepgram-transcription': 'mic-line', 'difm-calendar': 'calendar-line', 'difm-playbook': 'book-open-line',
  discord: 'discord-line', email: 'mail-send-line', 'fast-api': 'flashlight-line', github: 'github-line', gmail: 'mail-line',
  'google-calendar': 'calendar-event-line', 'google-workspace': 'google-line', 'hermes-skills': 'graduation-cap-line',
  'home-assistant': 'home-wifi-line', 'image-gen': 'image-add-line', 'image-prompting': 'magic-line', jev: 'robot-2-line',
  kuinetic: 'movie-line', meetings: 'team-line', meilisearch: 'search-line', 'openai-voice': 'volume-up-line',
  opentelemetry: 'pulse-line', 'page-builder': 'layout-line', posthog: 'line-chart-line', resend: 'send-plane-line',
  'scan-templates': 'scan-2-line', 'security-guidance': 'shield-check-line', sentry: 'bug-line', 'shadcn-ui': 'layout-grid-line',
  signal: 'chat-private-line', slack: 'slack-line', 'slide-design': 'slideshow-line', 'software-engineering': 'code-s-slash-line',
  supabase: 'database-2-line', telegram: 'telegram-line', 'ui-ux-design': 'palette-line', 'video-gen': 'video-add-line',
  weather: 'sun-cloudy-line', 'web-search': 'global-line', 'web-speech': 'voiceprint-line', whatsapp: 'whatsapp-line', 'workspace-starter': 'folder-line',
};

/** The plugin's own icon, else the one its first schedule recipe declares, else a plain puzzle piece. */
export function packageIcon({ id, contributions }: Pick<InstalledPackage, 'id' | 'contributions'>) {
  return bundledIcons[id] ?? contributions?.scheduleRecipes?.[0]?.icon ?? 'puzzle-2-line';
}
