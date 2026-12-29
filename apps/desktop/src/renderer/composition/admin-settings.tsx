import { useLocalAccessSection } from './local-access.tsx';
import { useT } from '@jini-ai/ui';
import type { ComponentProps } from 'react';
import type { BackupBridge, SettingsContribution } from '@difm/contracts';
import { Settings as AdminSettings, type SettingsProps as ViewProps, type SettingsSection } from '@difm/admin/react';
import { ActionModeSettings } from './extensions.tsx';
import { AgentSettings } from '../pages/AgentSettings.tsx';
import { VoiceSettings } from '../audio/VoiceSettings.tsx';
import { Glyph } from '../shared/IconButton.tsx';
import { messagingNotifySettings } from './messaging-notify.tsx';
import { backupControls } from '../bridge.ts';
import { adminUi } from './admin-ui.ts';
import { AppearanceSettings } from './appearance-settings.tsx';
import { appearanceController } from '../theme/appearance-controller.ts';

export interface SettingsProps extends Omit<ViewProps, 'sections' | 'execution' | 'backups'>, Pick<ComponentProps<typeof AgentSettings>, 'inventory' | 'canScan'> {
  backups?: BackupBridge;
  notifications?: Parameters<typeof messagingNotifySettings>[0]['notifications'];
  messaging?: Parameters<typeof messagingNotifySettings>[0]['messaging'];
  audio?: ComponentProps<typeof VoiceSettings>['bridge'];
  audioState?: ComponentProps<typeof VoiceSettings>['state'];
  secrets?: ComponentProps<typeof VoiceSettings>['secrets'];
}

export function Settings({ inventory, canScan, notifications, messaging, audio, audioState, secrets, backups, ...props }: SettingsProps) {
  const t = useT();
  const { notification, channel } = messagingNotifySettings({ messaging, notifications, t });
  const theming = appearanceController();
  const execution: SettingsSection = { id: 'execution', label: t('AI agent'),
    icon: <Glyph name="robot-2-line" />, panel: <AgentSettings inventory={inventory} canScan={canScan} /> };
  const sections: SettingsContribution<SettingsSection>[] = [notification, channel, {
    id: 'local-access', section: { ...useLocalAccessSection(), icon: <Glyph name="lock-line" /> },
  }, {
    id: 'voice', section: { id: 'voice', label: t('Voice'), icon: <Glyph name="mic-line" />,
      panel: <VoiceSettings bridge={audio} state={audioState} secrets={secrets} /> },
  }, {
    id: 'action-modes', section: { id: 'action-modes', label: t('How the AI can act'), panel: <ActionModeSettings /> },
  }];
  return <AdminSettings {...props} ui={adminUi} execution={execution} backups={backupControls(backups)} sections={sections}
    themePicker={theming && <AppearanceSettings controller={theming} />} />;
}
